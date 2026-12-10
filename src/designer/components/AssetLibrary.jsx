import { useCallback, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useCanvas } from "../hooks/useCanvas.jsx";
import { listPrivateDesignAssets } from "../utils/designerApi.js";
import { insertDesignAsset } from "../utils/insertDesignAsset.js";
import { apiUrl } from "../../lib/apiBase.js";

const VINTAGE_COMIC_ASSETS = Array.from({ length: 59 }, (_, index) => {
  const fileNumber = String(index + 1).padStart(3, "0");
  const fileName = `diseno-${fileNumber}.${fileNumber === "045" ? "gif" : "jpg"}`;
  const path = `vintage comic/${fileName}`;
  return {
    path,
    name: fileName,
    url: `/${path.split("/").map(encodeURIComponent).join("/")}`,
  };
});

const CATEGORIES = [
  { value: "", label: "Todos", icon: "grid_view", desc: "Todo el banco" },
  { value: "streetwear", label: "Streetwear", icon: "skateboarding", desc: "Urbano y acción" },
  { value: "cyberpunk", label: "Cyberpunk", icon: "memory", desc: "Sci-fi y tech" },
  { value: "graficos", label: "Gráficos", icon: "brush", desc: "Arte y diseño" },
  { value: "logos", label: "Logos", icon: "verified", desc: "Logos y posters" },
  { value: "minimalista", label: "Minimal", icon: "minimize", desc: "Simple y limpio" },
  { value: "texturas", label: "Texturas", icon: "texture", desc: "Fondos y tramas" },
  { value: "iconos", label: "Íconos", icon: "emoji_symbols", desc: "Símbolos" },
  { value: "general", label: "General", icon: "category", desc: "Varios" },
  { value: "vintage-comic", label: "Vintage Comic", icon: "auto_awesome", desc: "Ilustraciones retro" },
];

function getLicenseLabel(asset) {
  if (asset.license_status === "own") return "Diseño propio";
  if (asset.license_status === "commercial_authorized") return "Licencia comercial verificada";
  if (asset.license_status === "pending" || asset.license_status === "pending_verification") return "Pendiente de verificar";
  if (asset.license_status === "restricted") return "Restringido";
  return "Licencia no informada";
}

function canUseAsset(asset, isPrivateAsset) {
  return isPrivateAsset || ["own", "commercial_authorized"].includes(asset.license_status);
}

export default function AssetLibrary({
  manualSync,
  activeCanvasOverride,
  initialView = "menu",
  initialCategory = "",
  initialScope = "shared",
  embedded = false,
  onBack,
  searchValue,
  onSearchChange,
}) {
  const { frontCanvas, backCanvas } = useCanvas();
  const selectedView = useSelector((state) => state.designer?.selectedView || "front");
  const canvasToUse = activeCanvasOverride === undefined
    ? selectedView === "back" ? backCanvas : frontCanvas
    : activeCanvasOverride;

  const [assets, setAssets] = useState([]);
  const [counts, setCounts] = useState({});
  const [vintageComicCount, setVintageComicCount] = useState(VINTAGE_COMIC_ASSETS.length);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState(initialCategory);
  const [search, setSearch] = useState("");
  const currentSearch = searchValue ?? search;
  const updateSearch = onSearchChange || setSearch;
  const [adding, setAdding] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [view, setView] = useState(initialView);
  const [scope, setScope] = useState(initialScope);
  const [apiMode, setApiMode] = useState("checking");
  const [preview, setPreview] = useState(null);
  const [previewZoom, setPreviewZoom] = useState(1);
  const gridRef = useRef(null);
  const gridScrollPositionRef = useRef(0);

  useEffect(() => {
    let active = true;
    fetch(apiUrl("/health"))
      .then((response) => response.ok ? response.json() : null)
      .then((health) => {
        if (active) setApiMode(health?.persistence === "d1+r2" ? "cloudflare" : "shared");
      })
      .catch(() => {
        if (active) setApiMode("shared");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (apiMode !== "shared") return;
    fetch(apiUrl("/api/assets/categories"))
      .then((response) => response.json())
      .then((data) => {
        const map = {};
        (data.categories || []).forEach((item) => { map[item.value] = item.count; });
        map[""] = Object.values(map).reduce((total, count) => total + count, 0);
        setCounts(map);
      })
      .catch(() => {});
  }, [apiMode]);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "18", page: String(page) });
      if (category) params.set("category", category);
      if (currentSearch.trim()) params.set("search", currentSearch.trim());
      const response = await fetch(apiUrl(`/api/assets?${params}`));
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Error cargando imágenes.");
      setAssets(data.assets || []);
      setTotalPages(data.pagination?.pages || 1);
      setTotalItems(data.pagination?.total || 0);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [category, currentSearch, page]);

  const fetchPrivateAssets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (!localStorage.getItem("accessToken")) {
        throw new Error("Iniciá sesión para consultar tus imágenes privadas en R2.");
      }
      const privateAssets = await listPrivateDesignAssets();
      setAssets(privateAssets);
      setTotalPages(1);
      setTotalItems(privateAssets.length);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchVintageComicAssets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (apiMode === "cloudflare") {
        const params = new URLSearchParams({ category: "vintage-comic", limit: "100", page: "1" });
        if (currentSearch.trim()) params.set("search", currentSearch.trim());
        const response = await fetch(apiUrl(`/api/assets?${params}`));
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Error cargando Vintage Comic desde R2.");
        const r2Assets = data.assets || [];
        const r2Count = data.pagination?.total || r2Assets.length;
        if (r2Assets.length) {
          setAssets(r2Assets);
          setVintageComicCount(r2Count);
          setTotalPages(1);
          setTotalItems(r2Count);
          return;
        }
      }

      const query = currentSearch.trim().toLowerCase();
      const localAssets = query
        ? VINTAGE_COMIC_ASSETS.filter((asset) => asset.name.toLowerCase().includes(query))
        : VINTAGE_COMIC_ASSETS;
      setAssets(localAssets);
      setVintageComicCount(VINTAGE_COMIC_ASSETS.length);
      setTotalPages(1);
      setTotalItems(localAssets.length);
    } catch (loadError) {
      setError(loadError.message || "Error cargando Vintage Comic.");
    } finally {
      setLoading(false);
    }
  }, [apiMode, currentSearch]);

  const cloudflareR2 = apiMode === "cloudflare";
  const loadAssets = scope === "vintage"
    ? fetchVintageComicAssets
    : cloudflareR2 || scope === "private" ? fetchPrivateAssets : fetchAssets;

  useEffect(() => {
    if (apiMode !== "checking") loadAssets();
  }, [apiMode, loadAssets]);
  useEffect(() => { setPage(1); }, [category, currentSearch]); // eslint-disable-line react-hooks/set-state-in-effect

  const selectCategory = (selectedCategory) => {
    setScope(selectedCategory === "vintage-comic" ? "vintage" : "shared");
    setCategory(selectedCategory);
    setView("grid");
  };

  const selectPrivateAssets = () => {
    setScope("private");
    setCategory("");
    setSearch("");
    setPage(1);
    setView("grid");
  };

  const openPreview = (asset) => {
    gridScrollPositionRef.current = gridRef.current?.scrollTop || 0;
    setPreviewZoom(1);
    setPreview(asset);
  };

  const closePreview = () => {
    setPreview(null);
    setPreviewZoom(1);
    const restoreScroll = () => {
      if (gridRef.current) gridRef.current.scrollTop = gridScrollPositionRef.current;
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(restoreScroll);
    else restoreScroll();
  };

  const addToCanvas = async (asset) => {
    const target = canvasToUse;
    const assetKey = asset.path || asset.id;
    const isPrivateAsset = scope === "private";
    if (!target || adding) return;
    setAdding(assetKey);
    try {
      await insertDesignAsset({ asset, target, manualSync, privateAsset: isPrivateAsset });
      if (preview) closePreview();
    } catch (insertError) {
      setError(insertError.message || "No se pudo cargar la imagen en el canvas.");
    } finally {
      setAdding(null);
    }
  };

  const activeCat = CATEGORIES.find((item) => item.value === category) || CATEGORIES[0];

  return (
    <div className="relative flex h-full min-h-0 flex-col gap-2 bg-white text-zinc-950">
      {view === "menu" && (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          <p className="mb-1 text-[10px] font-black uppercase tracking-[0.25em] text-lime-700">
            Elegí una categoría
          </p>
          {CATEGORIES.filter((item) => apiMode !== "cloudflare" || item.value === "vintage-comic").map((item) => (
            <button key={item.value} type="button" onClick={() => selectCategory(item.value)}
              className="group flex items-center gap-3 rounded-2xl border border-zinc-200 p-3 text-left transition-all hover:border-lime-400 hover:bg-lime-50 active:scale-[0.98]">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50">
                <span className="material-symbols-outlined text-[18px] text-lime-700">{item.icon}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black">{item.label}</p>
                <p className="text-[10px] text-zinc-500">{item.desc}</p>
              </div>
              {(item.value === "vintage-comic" ? vintageComicCount : counts[item.value]) > 0 && (
                <span className="rounded-full bg-lime-100 px-2 py-0.5 text-[10px] font-black text-lime-800">
                  {item.value === "vintage-comic" ? vintageComicCount : counts[item.value]}
                </span>
              )}
              <span className="material-symbols-outlined text-[16px] text-zinc-400 group-hover:text-lime-700">chevron_right</span>
            </button>
          ))}
          {localStorage.getItem("accessToken") && (
            <button type="button" onClick={selectPrivateAssets}
              className="group flex items-center gap-3 rounded-2xl border border-zinc-200 p-3 text-left transition-all hover:border-lime-400 hover:bg-lime-50">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50">
                <span className="material-symbols-outlined text-[18px] text-lime-700">folder_shared</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black">Mis archivos</p>
                <p className="text-[10px] text-zinc-500">Imágenes privadas de tu proyecto</p>
              </div>
              <span className="material-symbols-outlined text-[16px] text-zinc-400">chevron_right</span>
            </button>
          )}
        </div>
      )}

      {view === "grid" && (
        <>
          {!embedded && <div className="flex shrink-0 items-center gap-2 border-b border-zinc-200 pb-2">
            <button type="button" onClick={() => onBack ? onBack() : setView("menu")}
              aria-label="Volver a categorías"
              className="shrink-0 rounded-xl p-1.5 text-zinc-500 transition-colors hover:bg-lime-50 hover:text-lime-700">
              <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            </button>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-lime-200 bg-lime-50">
              <span className="material-symbols-outlined text-[16px] text-lime-700">
                {scope === "private" ? "folder_shared" : activeCat.icon}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-black">{scope === "private" ? "Mis archivos" : activeCat.label}</p>
              <p className="text-[10px] text-zinc-500">{totalItems} imágenes reales disponibles</p>
            </div>
          </div>}

          {!embedded && ((!cloudflareR2 && scope === "shared") || scope === "vintage") ? (
            <div className="relative shrink-0">
              <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[15px] text-zinc-400">search</span>
              <input type="text" value={currentSearch} onChange={(event) => updateSearch(event.target.value)}
                placeholder="Buscar..."
                className="w-full rounded-xl border border-zinc-200 bg-white py-2 pl-8 pr-3 text-xs text-zinc-900 placeholder-zinc-400 focus:border-lime-500 focus:outline-none" />
              {currentSearch && (
                <button type="button" onClick={() => updateSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700">
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              )}
            </div>
          ) : null}

          <div ref={gridRef} data-testid="asset-library-grid" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {loading ? (
              <div className="flex items-center justify-center py-10">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-lime-500 border-t-transparent" />
              </div>
            ) : error ? (
              <div className="py-8 text-center">
                <p className="text-xs text-red-600">{error}</p>
                <button type="button" onClick={loadAssets} className="mt-3 text-xs font-bold text-lime-700 hover:underline">Reintentar</button>
              </div>
            ) : assets.length === 0 ? (
              <div className="py-10 text-center">
                <span className="material-symbols-outlined mb-2 block text-[40px] text-zinc-300">image_not_supported</span>
                <p className="text-xs text-zinc-500">Sin imágenes en esta categoría</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {assets.map((asset) => {
                  const assetKey = asset.path || asset.id;
                  return (
                    <article key={assetKey} className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
                      <button type="button" onClick={() => openPreview(asset)}
                        title={asset.name}
                        aria-label={`Abrir ${asset.name}`}
                        className="group relative block aspect-square w-full overflow-hidden bg-zinc-100">
                        <img src={asset.url} alt={asset.name} loading="lazy"
                          className={`h-full w-full ${scope === "vintage" ? "object-contain" : "object-cover"} transition-transform group-hover:scale-[1.03]`} />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/10">
                          <span className="material-symbols-outlined rounded-full bg-white/95 p-2 text-lime-700 opacity-0 shadow-sm transition-opacity group-hover:opacity-100">zoom_in</span>
                        </div>
                      </button>
                      <div className="p-2">
                        <p className="truncate text-[11px] font-bold" title={asset.name}>{asset.name}</p>
                        <p className="mt-0.5 truncate text-[9px] text-zinc-500">Vintage Comic · {getLicenseLabel(asset)}</p>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {!loading && !cloudflareR2 && scope === "shared" && totalPages > 1 && (
              <div className="mt-3 flex items-center justify-center gap-2 pb-2">
                <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1}
                  className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 disabled:opacity-30">
                  <span className="material-symbols-outlined text-[16px]">chevron_left</span>
                </button>
                <span className="text-[10px] font-bold text-zinc-500">{page} / {totalPages}</span>
                <button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page === totalPages}
                  className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 disabled:opacity-30">
                  <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {preview && (
        <div role="dialog" aria-modal="true" aria-label={`Vista ampliada de ${preview.name}`} className="absolute inset-0 z-30 flex items-center justify-center bg-white/95 p-3 backdrop-blur-sm">
          <div className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-zinc-100 p-3">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-lime-700">Vintage y Retro · Vintage Comic</p>
                <h3 className="truncate text-sm font-black">{preview.name}</h3>
                <p className="text-[10px] text-zinc-500">Licencia: {getLicenseLabel(preview)}</p>
              </div>
              <button type="button" aria-label="Volver a la galería" onClick={closePreview} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-zinc-100 p-2">
              <img src={preview.url} alt={preview.name} style={{ transform: `scale(${previewZoom})`, transformOrigin: "center" }} className="mx-auto max-h-[55vh] w-full object-contain transition-transform" />
            </div>
            <div className="flex items-center justify-center gap-2 border-t border-zinc-100 p-2">
              <button type="button" aria-label="Reducir imagen" disabled={previewZoom <= 0.75} onClick={() => setPreviewZoom((value) => Math.max(0.75, value - 0.25))} className="rounded-lg border border-zinc-200 px-3 py-1 text-xs font-bold disabled:opacity-40">−</button>
              <span className="min-w-12 text-center text-xs font-bold">{Math.round(previewZoom * 100)}%</span>
              <button type="button" aria-label="Ampliar imagen" disabled={previewZoom >= 2} onClick={() => setPreviewZoom((value) => Math.min(2, value + 0.25))} className="rounded-lg border border-zinc-200 px-3 py-1 text-xs font-bold disabled:opacity-40">+</button>
            </div>
            <div className="grid grid-cols-2 gap-2 p-3">
              <button type="button" onClick={closePreview} className="rounded-xl border border-zinc-200 px-4 py-3 text-sm font-bold">Volver a la galería</button>
              <button type="button" disabled={!!adding || !canvasToUse || !canUseAsset(preview, scope === "private")} onClick={() => addToCanvas(preview)} className="rounded-xl bg-lime-400 px-4 py-3 text-sm font-black disabled:cursor-not-allowed disabled:opacity-50">{adding ? "Insertando…" : "Usar diseño"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
