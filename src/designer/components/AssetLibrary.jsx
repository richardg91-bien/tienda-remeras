import { useState, useEffect, useCallback } from "react";
import { useSelector } from "react-redux";
import * as fabric from "fabric";
import { useCanvas } from "../hooks/useCanvas.jsx";
import { CANVAS_CONFIG } from "../constants/designConstants.js";
import { getPrivateDesignAssetUrl, listPrivateDesignAssets } from "../utils/designerApi.js";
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
  { value: "",            label: "Todos",       icon: "grid_view",      color: "text-white",     desc: "Todo el banco" },
  { value: "streetwear",  label: "Streetwear",  icon: "skateboarding",  color: "text-primary",   desc: "Urbano y acción" },
  { value: "cyberpunk",   label: "Cyberpunk",   icon: "memory",         color: "text-secondary", desc: "Sci-fi y tech" },
  { value: "graficos",    label: "Gráficos",    icon: "brush",          color: "text-tertiary",  desc: "Arte y diseño" },
  { value: "logos",       label: "Logos",       icon: "verified",       color: "text-yellow-400",desc: "Logos y posters" },
  { value: "minimalista", label: "Minimal",     icon: "minimize",       color: "text-blue-400",  desc: "Simple y limpio" },
  { value: "texturas",    label: "Texturas",    icon: "texture",        color: "text-orange-400",desc: "Fondos y tramas" },
  { value: "iconos",      label: "Íconos",      icon: "emoji_symbols",  color: "text-pink-400",  desc: "Símbolos" },
  { value: "general",     label: "General",     icon: "category",       color: "text-gray-400",  desc: "Varios" },
  { value: "vintage-comic", label: "Vintage Comic", icon: "auto_awesome", color: "text-red-400", desc: "Ilustraciones retro" },
];

export default function AssetLibrary({ manualSync, activeCanvasOverride }) {
  // Lee directamente del contexto y del store — nunca stale
  const { frontCanvas, backCanvas } = useCanvas();
  const selectedView = useSelector(s => s.designer?.selectedView || "front");
  const canvasToUse  = activeCanvasOverride === undefined
    ? selectedView === "back" ? backCanvas : frontCanvas
    : activeCanvasOverride;

  const [assets, setAssets]         = useState([]);
  const [counts, setCounts]         = useState({});
  const [vintageComicCount, setVintageComicCount] = useState(VINTAGE_COMIC_ASSETS.length);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState("");
  const [category, setCategory]     = useState("");
  const [search, setSearch]         = useState("");
  const [adding, setAdding]         = useState(null);
  const [page, setPage]             = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [view, setView]             = useState("menu");
  const [scope, setScope]           = useState("shared");
  const [apiMode, setApiMode]       = useState("checking");

  // The Cloudflare Worker exposes private R2 assets, while the legacy API owns
  // the shared catalog at /api/assets. Detect the configured API before loading either.
  useEffect(() => {
    let active = true;
    fetch(apiUrl("/health"))
      .then((response) => response.ok ? response.json() : null)
      .then((health) => {
        if (active) setApiMode(health?.persistence === "d1+r2" ? "cloudflare" : "shared");
      })
      .catch(() => { if (active) setApiMode("shared"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (apiMode !== "shared") return;
    fetch(apiUrl("/api/assets/categories"))
      .then(r => r.json())
      .then(d => {
        const map = {};
        (d.categories || []).forEach(c => { map[c.value] = c.count; });
        map[""] = Object.values(map).reduce((a, b) => a + b, 0);
        setCounts(map);
      })
      .catch(() => {});
  }, [apiMode]);

  // Carga imágenes
  const fetchAssets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "18", page: String(page) });
      if (category) params.set("category", category);
      if (search.trim()) params.set("search", search.trim());
      const res  = await fetch(apiUrl(`/api/assets?${params}`));
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Error cargando imágenes.");
      setAssets(data.assets || []);
      setTotalPages(data.pagination?.pages || 1);
      setTotalItems(data.pagination?.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [category, search, page]);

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
    } catch (err) {
      setError(err.message);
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
        if (search.trim()) params.set("search", search.trim());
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

      const query = search.trim().toLowerCase();
      const localAssets = query
        ? VINTAGE_COMIC_ASSETS.filter((asset) => asset.name.toLowerCase().includes(query))
        : VINTAGE_COMIC_ASSETS;
      setAssets(localAssets);
      setVintageComicCount(VINTAGE_COMIC_ASSETS.length);
      setTotalPages(1);
      setTotalItems(localAssets.length);
    } catch (err) {
      setError(err.message || "Error cargando Vintage Comic.");
    } finally {
      setLoading(false);
    }
  }, [apiMode, search]);

  const cloudflareR2 = apiMode === "cloudflare";
  const loadAssets = scope === "vintage"
    ? fetchVintageComicAssets
    : cloudflareR2 || scope === "private" ? fetchPrivateAssets : fetchAssets;
  useEffect(() => {
    if (apiMode !== "checking") loadAssets();
  }, [apiMode, loadAssets]);
  useEffect(() => { setPage(1); }, [category, search]); // eslint-disable-line react-hooks/set-state-in-effect

  const selectCategory = (cat) => {
    setScope(cat === "vintage-comic" ? "vintage" : "shared");
    setCategory(cat);
    setView("grid");
  };

  const selectPrivateAssets = () => {
    setScope("private");
    setCategory("");
    setSearch("");
    setPage(1);
    setView("grid");
  };

  // Agrega imagen al canvas 2D de Fabric.js
  const addToCanvas = async (asset) => {
    const target = canvasToUse; // captura el valor actual en este render
    const assetKey = asset.path || asset.id;
    const isPrivateAsset = scope === "private";
    if (!target || adding) return;
    setAdding(assetKey);
    try {
      const source = isPrivateAsset ? await getPrivateDesignAssetUrl(asset.path) : asset.url;
      const img   = await fabric.Image.fromURL(source, { crossOrigin: "anonymous" });
      const maxW  = CANVAS_CONFIG.width  * 0.4;
      const maxH  = CANVAS_CONFIG.height * 0.4;
      const scale = Math.min(maxW / img.width, maxH / img.height);
      img.scale(scale);
      img.set({
        left: (target.width  - img.getScaledWidth())  / 2,
        top:  (target.height - img.getScaledHeight()) / 2,
        originalScaleX: scale,
        originalScaleY: scale,
        lockScalingFlip: true,
        ...(!asset.path && asset.id ? { assetId: asset.id } : {}),
        ...(isPrivateAsset ? { privateAssetPath: asset.path } : {}),
      });
      target.add(img);
      target.setActiveObject(img);
      target.renderAll();
      // Pequeño delay para que Fabric termine antes de sincronizar con el 3D
      await new Promise(r => setTimeout(r, 80));
      manualSync?.();
    } catch (err) {
      setError(err.message || "No se pudo cargar la imagen en el canvas.");
    } finally {
      setAdding(null);
    }
  };

  const activeCat = CATEGORIES.find(c => c.value === category) || CATEGORIES[0];

  return (
    <div className="flex flex-col h-full gap-2">

      {/* Vista: Menú de categorías */}
      {view === "menu" && (
        <div className="flex flex-col gap-2 flex-1 overflow-y-auto pr-1">
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-primary mb-1">
            Elegí una categoría
          </p>
          {CATEGORIES.filter((cat) => apiMode !== "cloudflare" || cat.value === "vintage-comic").map((cat) => (
            <button key={cat.value} onClick={() => selectCategory(cat.value)}
              className="flex items-center gap-3 p-3 rounded-2xl border border-white/8
                         hover:border-primary/40 hover:bg-white/5 transition-all duration-200
                         group text-left active:scale-95">
              <div className="w-9 h-9 rounded-xl glass-panel flex items-center justify-center flex-shrink-0">
                <span className={`material-symbols-outlined text-[18px] ${cat.color}`}>{cat.icon}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-black text-white">{cat.label}</p>
                <p className="text-[10px] text-gray-600">{cat.desc}</p>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {(cat.value === "vintage-comic" ? vintageComicCount : counts[cat.value]) > 0 && (
                  <span className="text-[10px] font-black text-gray-600 bg-white/5
                                   px-2 py-0.5 rounded-full border border-white/8">
                    {cat.value === "vintage-comic" ? vintageComicCount : counts[cat.value]}
                  </span>
                )}
                <span className="material-symbols-outlined text-gray-700 text-[16px]
                                 group-hover:text-primary transition-colors">chevron_right</span>
              </div>
            </button>
          ))}
          {localStorage.getItem("accessToken") && (
            <button onClick={selectPrivateAssets}
              className="flex items-center gap-3 p-3 rounded-2xl border border-white/8
                         hover:border-primary/40 hover:bg-white/5 transition-all duration-200
                         group text-left active:scale-95">
              <div className="w-9 h-9 rounded-xl glass-panel flex items-center justify-center flex-shrink-0">
                <span className="material-symbols-outlined text-[18px] text-primary">folder_shared</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-black text-white">Mis archivos</p>
                <p className="text-[10px] text-gray-600">Imágenes privadas de tu proyecto</p>
              </div>
              <span className="material-symbols-outlined text-gray-700 text-[16px] group-hover:text-primary transition-colors">
                chevron_right
              </span>
            </button>
          )}
          {cloudflareR2 && !localStorage.getItem("accessToken") && (
            <p role="status" className="rounded-xl border border-white/10 p-3 text-xs text-gray-400">
              Iniciá sesión para consultar las imágenes privadas de tu proyecto en R2.
            </p>
          )}
        </div>
      )}

      {/* Vista: Grilla de imágenes */}
      {view === "grid" && (
        <>
          {/* Header con back + título + búsqueda */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button onClick={() => setView("menu")}
              className="p-1.5 rounded-xl text-gray-500 hover:text-primary hover:bg-white/5 transition-colors flex-shrink-0">
              <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            </button>
            <div className="w-6 h-6 rounded-lg glass-panel flex items-center justify-center flex-shrink-0">
              <span className={`material-symbols-outlined text-[14px] ${activeCat.color}`}>
                {scope === "private" ? "folder_shared" : activeCat.icon}
              </span>
            </div>
            <p className="text-xs font-black text-white truncate flex-1">{scope === "private" ? "Mis archivos" : activeCat.label}</p>
            <span className="text-[10px] text-gray-600 flex-shrink-0">{totalItems}</span>
          </div>

          {/* Buscador */}
          {(!cloudflareR2 && scope === "shared") || scope === "vintage" ? <div className="relative flex-shrink-0">
            <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2
                             text-gray-600 text-[15px] pointer-events-none">search</span>
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar..."
              className="w-full bg-zinc-900 border border-white/10 rounded-xl
                         pl-8 pr-3 py-2 text-xs text-white placeholder-gray-600
                         focus:outline-none focus:border-primary transition-colors" />
            {search && (
              <button onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-600 hover:text-white">
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            )}
          </div> : null}

          {/* Grilla */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center py-10">
                <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : error ? (
              <div className="text-center py-8">
                <p className="text-red-400 text-xs">{error}</p>
                <button onClick={loadAssets} className="mt-3 text-xs text-primary hover:underline">Reintentar</button>
              </div>
            ) : assets.length === 0 ? (
              <div className="text-center py-10">
                <span className="material-symbols-outlined text-[40px] text-gray-700 block mb-2">image_not_supported</span>
                <p className="text-gray-600 text-xs">Sin imágenes en esta categoría</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {assets.map((asset) => {
                  const assetKey = asset.path || asset.id;
                  return <button key={assetKey} onClick={() => addToCanvas(asset)} disabled={!!adding}
                    title={asset.name}
                    className="relative group aspect-square rounded-xl overflow-hidden
                               border border-white/8 hover:border-primary/50
                               transition-all duration-200 hover:scale-[1.04]
                               active:scale-95 disabled:opacity-50 disabled:cursor-wait bg-zinc-900">
                    <img src={asset.url} alt={asset.name} loading="lazy"
                      className={`w-full h-full ${scope === "vintage" ? "object-contain" : "object-cover"}`} />
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100
                                    transition-opacity duration-200 flex items-center justify-center">
                      {adding === assetKey ? (
                        <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <span className="material-symbols-outlined text-primary text-[20px]">add_circle</span>
                      )}
                    </div>
                  </button>;
                })}
              </div>
            )}

            {/* Paginación */}
            {!loading && !cloudflareR2 && scope === "shared" && totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-3 pb-2">
                <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page===1}
                  className="p-1.5 rounded-lg border border-white/10 text-gray-500
                             hover:text-white disabled:opacity-30 transition-colors">
                  <span className="material-symbols-outlined text-[16px]">chevron_left</span>
                </button>
                <span className="text-[10px] text-gray-500 font-bold">{page} / {totalPages}</span>
                <button onClick={() => setPage(p => Math.min(totalPages, p+1))} disabled={page===totalPages}
                  className="p-1.5 rounded-lg border border-white/10 text-gray-500
                             hover:text-white disabled:opacity-30 transition-colors">
                  <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
