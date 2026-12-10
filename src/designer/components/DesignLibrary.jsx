import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { DESIGN_LIBRARY_CATEGORIES, DESIGN_LICENSE_STATUSES } from "../../data/designLibraryCategories.js";
import { listDesignLibraryAssets, setDesignLibraryFavorite, uploadDesignLibraryAsset } from "../utils/designerApi.js";
import { useCanvas } from "../hooks/useCanvas.jsx";
import LegacyAssetLibrary from "./AssetLibrary.jsx";
import { insertDesignAsset } from "../utils/insertDesignAsset.js";

const ACCEPTED_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const FORMAT_OPTIONS = ["png", "jpg", "jpeg", "webp", "svg"];

function formatLabel(format) {
  return String(format || "").toUpperCase();
}

function getLicenseStatus(asset) {
  return DESIGN_LICENSE_STATUSES.find((item) => item.value === asset.license_status)
    || DESIGN_LICENSE_STATUSES.find((item) => item.value === "pending");
}

function canUseAsset(asset) {
  return getLicenseStatus(asset).insertable;
}

function licenseBadgeClasses(status) {
  if (status === "own") return "border-lime-300 bg-lime-100 text-lime-900";
  if (status === "commercial_authorized") return "border-emerald-300 bg-emerald-50 text-emerald-800";
  if (status === "restricted") return "border-red-300 bg-red-50 text-red-700";
  if (status === "inspiration") return "border-sky-300 bg-sky-50 text-sky-700";
  return "border-amber-300 bg-amber-50 text-amber-800";
}

export default function DesignLibrary({ manualSync, activeCanvasOverride }) {
  const canvasContext = useCanvas();
  const selectedView = useSelector((state) => state.designer?.selectedView || "front");
  const canvas = activeCanvasOverride === undefined
    ? selectedView === "back" ? canvasContext.backCanvas : canvasContext.frontCanvas
    : activeCanvasOverride;
  const [assets, setAssets] = useState([]);
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [search, setSearch] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [licenseFilter, setLicenseFilter] = useState("");
  const [formatFilter, setFormatFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [importFiles, setImportFiles] = useState([]);
  const [importCategory, setImportCategory] = useState(DESIGN_LIBRARY_CATEGORIES[0].value);
  const [importSubcategory, setImportSubcategory] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [dtf, setDtf] = useState(false);
  const [uvDtf, setUvDtf] = useState(false);
  const [licenseStatus, setLicenseStatus] = useState("pending");
  const [provenance, setProvenance] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResults, setImportResults] = useState([]);
  const [adding, setAdding] = useState(false);
  const [legacyMode, setLegacyMode] = useState(false);
  const galleryScrollRef = useRef(null);
  const galleryScrollPositionRef = useRef(0);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAssets(await listDesignLibraryAssets({
        category,
        subcategory,
        search: search.trim(),
        favoritesOnly,
      }));
    } catch (loadError) {
      setError(loadError.message || "No se pudo cargar la biblioteca.");
    } finally {
      setLoading(false);
    }
  }, [category, subcategory, search, favoritesOnly]);

  useEffect(() => { loadAssets(); }, [loadAssets]); // eslint-disable-line react-hooks/set-state-in-effect

  const previewUrls = useMemo(() => importFiles.map((file) => (
    typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : ""
  )), [importFiles]);
  useEffect(() => () => {
    previewUrls.forEach((url) => {
      if (url && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
    });
  }, [previewUrls]);

  const categoryDefinition = DESIGN_LIBRARY_CATEGORIES.find((item) => item.value === category);
  const importCategoryDefinition = DESIGN_LIBRARY_CATEGORIES.find((item) => item.value === importCategory);
  const filteredAssets = useMemo(() => assets.filter((asset) => {
    if (licenseFilter && asset.license_status !== licenseFilter) return false;
    if (formatFilter && String(asset.format || "").toLowerCase() !== formatFilter) return false;
    return true;
  }), [assets, formatFilter, licenseFilter]);
  const selectedAssets = useMemo(
    () => filteredAssets.filter((asset) => selectedIds.has(asset.id)),
    [filteredAssets, selectedIds],
  );
  const selectedCanBeUsed = selectedAssets.length > 0 && selectedAssets.every(canUseAsset);

  const openPreview = (asset) => {
    galleryScrollPositionRef.current = galleryScrollRef.current?.scrollTop || 0;
    setPreviewZoom(1);
    setSelected(asset);
  };

  const closePreview = () => {
    setSelected(null);
    setPreviewZoom(1);
    const restoreScroll = () => {
      if (galleryScrollRef.current) galleryScrollRef.current.scrollTop = galleryScrollPositionRef.current;
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(restoreScroll);
    else restoreScroll();
  };

  const chooseFiles = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    setImportFiles(files);
    setImportResults(files.map((file) => ({
      name: file.name,
      status: !ACCEPTED_TYPES.has(file.type)
        ? "Formato no admitido"
        : file.size > MAX_IMAGE_BYTES ? "Supera 8 MB" : "Pendiente",
    })));
  };

  const submitImport = async (event) => {
    event.preventDefault();
    if (!importFiles.length || importing) return;
    if (!importSubcategory) {
      setError("Elegí una subcategoría para clasificar los diseños.");
      return;
    }
    const tags = tagsText.split(",").map((tag) => tag.trim()).filter(Boolean);
    if (dtf) tags.push("dtf");
    if (uvDtf) tags.push("uv-dtf");
    setImporting(true);
    setError("");
    const results = await Promise.all(importFiles.map(async (file, index) => {
      if (importResults[index]?.status === "Importado") return importResults[index];
      if (!ACCEPTED_TYPES.has(file.type)) return { name: file.name, status: "Error: formato no admitido" };
      if (file.size > MAX_IMAGE_BYTES) return { name: file.name, status: "Error: supera 8 MB" };
      try {
        await uploadDesignLibraryAsset(file, {
          category: importCategory,
          subcategory: importSubcategory,
          tags,
          licenseStatus,
          provenance,
        });
        return { name: file.name, status: "Importado" };
      } catch (uploadError) {
        return { name: file.name, status: `Error: ${uploadError.message}` };
      }
    }));
    setImportResults(results);
    await loadAssets();
    setImporting(false);
  };

  const toggleFavorite = async (asset) => {
    try {
      await setDesignLibraryFavorite(asset.id, !asset.favorite);
      setAssets((current) => current.map((item) => (
        item.id === asset.id ? { ...item, favorite: asset.favorite ? 0 : 1 } : item
      )));
      if (selected?.id === asset.id) {
        setSelected((current) => ({ ...current, favorite: asset.favorite ? 0 : 1 }));
      }
      if (favoritesOnly && asset.favorite) {
        setSelectedIds((current) => {
          const next = new Set(current);
          next.delete(asset.id);
          return next;
        });
        await loadAssets();
      }
    } catch (favoriteError) {
      setError(favoriteError.message || "No se pudo actualizar el favorito.");
    }
  };

  const addDesignToCanvas = async (asset) => {
    if (!canvas || adding) return;
    if (!canUseAsset(asset)) {
      setError("Este recurso no puede insertarse: debe tener licencia comercial verificada o ser diseño propio.");
      return;
    }
    setAdding(true);
    setError("");
    try {
      await insertDesignAsset({
        asset: { ...asset, path: asset.object_key },
        target: canvas,
        manualSync,
        privateAsset: true,
      });
      closePreview();
    } catch (insertError) {
      setError(insertError.message || "No se pudo insertar el diseño.");
    } finally {
      setAdding(false);
    }
  };

  const addSelectedToCanvas = async () => {
    if (!canvas || adding || !selectedCanBeUsed) return;
    setAdding(true);
    setError("");
    try {
      for (const asset of selectedAssets) {
        await insertDesignAsset({
          asset: { ...asset, path: asset.object_key },
          target: canvas,
          manualSync,
          privateAsset: true,
        });
      }
      setSelectedIds(new Set());
    } catch (insertError) {
      setError(insertError.message || "No se pudieron insertar todos los diseños seleccionados.");
    } finally {
      setAdding(false);
    }
  };

  const toggleSelected = (assetId) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(assetId)) next.delete(assetId);
      else next.add(assetId);
      return next;
    });
  };

  const clearFilters = () => {
    setCategory("");
    setSubcategory("");
    setSearch("");
    setFavoritesOnly(false);
    setLicenseFilter("");
    setFormatFilter("");
    setSelectedIds(new Set());
  };

  const startImport = () => {
    if (!localStorage.getItem("accessToken")) {
      setError("Iniciá sesión para importar y guardar diseños en tu biblioteca privada.");
      return;
    }
    setImportResults([]);
    setImportFiles([]);
    setImportSubcategory("");
    document.getElementById("design-library-import-input")?.click();
  };

  if (legacyMode) return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-white p-3 text-zinc-950 shadow-xl">
      <button type="button" onClick={() => setLegacyMode(false)} className="mb-2 self-start rounded-lg bg-lime-100 px-3 py-2 text-xs font-bold">← Biblioteca Central</button>
      <div className="min-h-0 flex-1"><LegacyAssetLibrary manualSync={manualSync} activeCanvasOverride={canvas} /></div>
    </section>
  );

  const showVintageComicGallery = category === "vintage-retro" && subcategory === "Vintage Comic";

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-950 shadow-xl" aria-label="Biblioteca de Diseños">
      <input id="design-library-import-input" type="file" multiple accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={chooseFiles} className="hidden" />
      <header className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-lime-700">ANATHEL DESIGN</p>
          <h2 className="truncate text-sm font-black">Biblioteca Central de Diseños</h2>
        </div>
        <button type="button" onClick={() => setLegacyMode(true)} aria-label="Abrir galería y archivos" title="Galería y archivos" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 hover:bg-lime-50">
          <span className="material-symbols-outlined text-lg">folder_open</span>
        </button>
        <button type="button" onClick={startImport} aria-label="Importar imágenes" title="Importar imágenes" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime-400 text-zinc-950 shadow-sm hover:bg-lime-300">
          <span className="material-symbols-outlined text-lg">upload</span>
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        <nav aria-label="Categorías de diseños" className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-200 p-2">
          <button type="button" onClick={() => { setCategory(""); setSubcategory(""); setSelectedIds(new Set()); }} className={`shrink-0 rounded-lg px-3 py-2 text-left text-xs font-semibold ${!category ? "bg-lime-100 text-zinc-950" : "text-zinc-600 hover:bg-zinc-100"}`}>Todos los diseños</button>
          {DESIGN_LIBRARY_CATEGORIES.map((item) => (
            <button key={item.value} type="button" onClick={() => { setCategory(item.value); setSubcategory(""); setSelectedIds(new Set()); }} className={`shrink-0 rounded-lg px-3 py-2 text-left text-xs font-semibold ${category === item.value ? "bg-lime-100 text-zinc-950" : "text-zinc-600 hover:bg-zinc-100"}`}>{item.label}</button>
          ))}
        </nav>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {category && <div className="flex shrink-0 items-center gap-2 border-b border-zinc-100 px-3 py-2">
            {subcategory && <button type="button" onClick={() => setSubcategory("")} aria-label={`Volver a las subcategorías de ${categoryDefinition?.label}`} className="shrink-0 rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800">
              <span className="material-symbols-outlined text-lg">arrow_back</span>
            </button>}
            <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-zinc-500">Subcategorías</span>
            <div className="no-scrollbar flex min-w-0 gap-2 overflow-x-auto" aria-label="Subcategorías">
              <button type="button" onClick={() => setSubcategory("")} className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold ${!subcategory ? "border-lime-400 bg-lime-100 text-zinc-950" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"}`}>Todas</button>
              {categoryDefinition?.subcategories.map((item) => (
                <button key={item} type="button" onClick={() => setSubcategory(item)} className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold ${subcategory === item ? "border-lime-400 bg-lime-100 text-zinc-950" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"}`}>{item}</button>
              ))}
            </div>
          </div>}

          {showVintageComicGallery && <div className="shrink-0 border-b border-zinc-100 p-2">
            <label className="relative block">
              <span className="sr-only">Buscar en Vintage Comic</span>
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[16px] text-zinc-400">search</span>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar en Vintage Comic" className="w-full rounded-lg border border-zinc-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-lime-500 focus:ring-1 focus:ring-lime-200" />
            </label>
          </div>}

          {!showVintageComicGallery && <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto border-b border-zinc-100 p-3">
            <label className="min-w-[180px] flex-1">
              <span className="sr-only">Buscar por nombre o etiquetas</span>
              <span className="relative block">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[16px] text-zinc-400">search</span>
                <input value={search} onChange={(event) => { setSearch(event.target.value); setSelectedIds(new Set()); }} placeholder="Buscar por nombre o etiquetas" className="w-full rounded-lg border border-zinc-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-lime-500 focus:ring-1 focus:ring-lime-200" />
              </span>
            </label>
            <select aria-label="Filtrar por licencia" value={licenseFilter} onChange={(event) => { setLicenseFilter(event.target.value); setSelectedIds(new Set()); }} className="w-[150px] shrink-0 rounded-lg border border-zinc-200 px-2 py-2 text-xs">
              <option value="">Todas las licencias</option>
              {DESIGN_LICENSE_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
            <select aria-label="Filtrar por formato" value={formatFilter} onChange={(event) => { setFormatFilter(event.target.value); setSelectedIds(new Set()); }} className="w-[130px] shrink-0 rounded-lg border border-zinc-200 px-2 py-2 text-xs">
              <option value="">Todos los formatos</option>
              {FORMAT_OPTIONS.map((item) => <option key={item} value={item}>{item.toUpperCase()}</option>)}
            </select>
            <button type="button" aria-pressed={favoritesOnly} onClick={() => { setFavoritesOnly((value) => !value); setSelectedIds(new Set()); }} className={`shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold ${favoritesOnly ? "border-lime-500 bg-lime-100" : "border-zinc-200"}`}>
              <span className="material-symbols-outlined mr-1 align-middle text-sm">{favoritesOnly ? "favorite" : "favorite_border"}</span>Favoritos
            </button>
          </div>}

          {error && <p role="alert" className="mx-3 mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          {showVintageComicGallery ? (
            <div className="min-h-0 flex-1 overflow-hidden">
              <LegacyAssetLibrary
                manualSync={manualSync}
                activeCanvasOverride={canvas}
                initialView="grid"
                initialCategory="vintage-comic"
                initialScope="vintage"
                embedded
                onBack={() => setSubcategory("")}
                searchValue={search}
                onSearchChange={(value) => setSearch(value)}
              />
            </div>
          ) : <>
          {selectedAssets.length > 0 && <div className="flex flex-wrap items-center gap-2 border-b border-lime-100 bg-lime-50 px-3 py-2">
            <p className="flex-1 text-xs font-bold text-lime-900">{selectedAssets.length} seleccionado(s)</p>
            {!selectedCanBeUsed && <p className="text-[10px] text-red-700">Solo pueden usarse diseños propios o con licencia comercial verificada.</p>}
            <button type="button" onClick={() => setSelectedIds(new Set())} className="rounded-lg border border-lime-200 px-3 py-1.5 text-xs font-semibold">Limpiar</button>
            <button type="button" disabled={adding || !selectedCanBeUsed} onClick={addSelectedToCanvas} className="rounded-lg bg-lime-400 px-3 py-1.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-50">{adding ? "Insertando…" : "Usar seleccionados"}</button>
          </div>}
          <div ref={galleryScrollRef} data-testid="design-library-grid" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
            {loading ? <p className="py-10 text-center text-xs text-zinc-500">Cargando diseños…</p> : filteredAssets.length === 0 ? (
              <div className="py-10 text-center">
                <span className="material-symbols-outlined text-4xl text-zinc-300">image_search</span>
                <p className="mt-2 text-xs text-zinc-500">No hay diseños para estos filtros.</p>
                <button type="button" onClick={clearFilters} className="mt-3 text-xs font-bold text-lime-700 hover:underline">Limpiar filtros</button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {filteredAssets.map((asset) => {
                  const license = getLicenseStatus(asset);
                  const isSelected = selectedIds.has(asset.id);
                  return <article key={asset.id} className={`overflow-hidden rounded-xl border bg-white transition-shadow ${isSelected ? "border-lime-500 shadow-[0_0_0_2px_rgba(163,214,53,.18)]" : "border-zinc-200 hover:shadow-md"}`}>
                    <div className="relative">
                      <button type="button" onClick={() => openPreview(asset)} className="block aspect-square w-full bg-zinc-100" aria-label={`Vista previa: ${asset.name}`}>
                        <img src={asset.url} alt={asset.name} loading="lazy" className="h-full w-full object-contain" />
                      </button>
                      <label className="absolute left-2 top-2 rounded-md bg-white/95 p-1 shadow-sm">
                        <span className="sr-only">Seleccionar {asset.name}</span>
                        <input type="checkbox" checked={isSelected} onChange={() => toggleSelected(asset.id)} className="accent-lime-500" />
                      </label>
                      <span className={`absolute bottom-2 left-2 rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-wide ${licenseBadgeClasses(license.value)}`}>{license.shortLabel}</span>
                    </div>
                    <div className="p-2">
                      <p className="truncate text-xs font-semibold" title={asset.name}>{asset.name}</p>
                      <p className="mt-1 truncate text-[10px] text-zinc-500">{asset.subcategory} · {formatLabel(asset.format)}</p>
                      <div className="mt-2 flex items-center gap-1">
                        <button type="button" onClick={() => openPreview(asset)} className="flex-1 rounded-md border border-zinc-200 px-2 py-1 text-[10px] font-bold hover:bg-zinc-50">Vista previa</button>
                        {license.insertable && <button type="button" disabled={adding || !canvas} onClick={() => addDesignToCanvas(asset)} className="rounded-md bg-lime-400 px-2 py-1 text-[10px] font-bold disabled:opacity-50">Usar</button>}
                        <button type="button" aria-label={`${asset.favorite ? "Quitar de" : "Agregar a"} favoritos: ${asset.name}`} onClick={() => toggleFavorite(asset)} className="p-1 text-lime-700"><span className="material-symbols-outlined text-base">{asset.favorite ? "favorite" : "favorite_border"}</span></button>
                      </div>
                    </div>
                  </article>;
                })}
              </div>
            )}
          </div>
          </>}
        </div>
      </div>

      {selected && <div role="dialog" aria-modal="true" aria-label={`Vista previa de ${selected.name}`} className="absolute inset-0 z-40 flex items-center justify-center bg-white/95 p-3 backdrop-blur-sm" onClick={closePreview}>
        <div className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-950 shadow-2xl" onClick={(event) => event.stopPropagation()}>
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-black">{selected.name}</h3>
              <p className="text-xs text-zinc-500">{selected.category} · {selected.subcategory} · {formatLabel(selected.format)}</p>
            </div>
            <button type="button" aria-label="Cerrar vista previa" onClick={closePreview} className="rounded-lg p-1 hover:bg-zinc-100"><span className="material-symbols-outlined">close</span></button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-xl bg-zinc-100">
            <img src={selected.url} alt={selected.name} style={{ transform: `scale(${previewZoom})`, transformOrigin: "center" }} className="mx-auto max-h-[55vh] w-full object-contain transition-transform" />
          </div>
          <div className="mt-2 flex items-center justify-center gap-2">
            <button type="button" aria-label="Reducir imagen" disabled={previewZoom <= 0.75} onClick={() => setPreviewZoom((value) => Math.max(0.75, value - 0.25))} className="rounded-lg border border-zinc-200 px-3 py-1 text-xs font-bold disabled:opacity-40">−</button>
            <span className="min-w-12 text-center text-xs font-bold">{Math.round(previewZoom * 100)}%</span>
            <button type="button" aria-label="Ampliar imagen" disabled={previewZoom >= 2} onClick={() => setPreviewZoom((value) => Math.min(2, value + 0.25))} className="rounded-lg border border-zinc-200 px-3 py-1 text-xs font-bold disabled:opacity-40">+</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1">{(selected.tags || []).map((tag) => <span key={tag} className="rounded-full bg-lime-100 px-2 py-1 text-[10px]">{tag}</span>)}</div>
          <p className="mt-2 text-[11px] text-zinc-500">Licencia: {getLicenseStatus(selected).label}</p>
          {selected.provenance && <p className="mt-1 break-words text-[11px] text-zinc-500">Procedencia: {selected.provenance}</p>}
          {selected.created_at && <p className="mt-1 text-[11px] text-zinc-400">Importado: {new Date(selected.created_at).toLocaleDateString()}</p>}
          {!canUseAsset(selected) && <p className="mt-3 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">Este recurso no puede insertarse hasta que tenga licencia comercial verificada o sea diseño propio.</p>}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={closePreview} className="rounded-xl border border-zinc-200 px-4 py-3 text-sm font-bold">Volver a la galería</button>
            <button type="button" disabled={adding || !canvas || !canUseAsset(selected)} onClick={() => addDesignToCanvas(selected)} className="rounded-xl bg-lime-400 px-4 py-3 text-sm font-black disabled:cursor-not-allowed disabled:opacity-50">{adding ? "Insertando…" : "Usar diseño"}</button>
          </div>
        </div>
      </div>}

      {importFiles.length > 0 && <div role="dialog" aria-modal="true" aria-label="Importar imágenes" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onClick={() => !importing && setImportFiles([])}>
        <form onSubmit={submitImport} className="max-h-[95vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4 text-zinc-950 shadow-2xl" onClick={(event) => event.stopPropagation()}>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black">Importar imágenes</h3>
              <p className="text-xs text-zinc-500">{importFiles.length} archivo(s) seleccionados · máximo 8 MB cada uno</p>
            </div>
            <button type="button" disabled={importing} aria-label="Cerrar importación" onClick={() => setImportFiles([])} className="rounded-lg p-1 hover:bg-zinc-100"><span className="material-symbols-outlined">close</span></button>
          </div>
          <div className="mb-4 grid max-h-36 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
            {importFiles.map((file, index) => <div key={`${file.name}-${index}`} className="relative aspect-square overflow-hidden rounded-lg bg-zinc-100" title={`${file.name} · ${formatLabel(file.name.split(".").pop())}`}>
              <img src={previewUrls[index]} alt={file.name} className="h-full w-full object-contain" />
              <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-[9px] text-white">{file.name} · {formatLabel(file.name.split(".").pop())}</span>
            </div>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold">Categoría<select required value={importCategory} onChange={(event) => { setImportCategory(event.target.value); setImportSubcategory(""); }} className="mt-1 w-full rounded-lg border border-zinc-200 px-2 py-2 text-xs">{DESIGN_LIBRARY_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <label className="text-xs font-semibold">Subcategoría<select required value={importSubcategory} onChange={(event) => setImportSubcategory(event.target.value)} className="mt-1 w-full rounded-lg border border-zinc-200 px-2 py-2 text-xs"><option value="">Elegir…</option>{importCategoryDefinition?.subcategories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label className="text-xs font-semibold sm:col-span-2">Etiquetas, separadas por coma<input value={tagsText} onChange={(event) => setTagsText(event.target.value)} placeholder="remera, ilustración" className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs" /></label>
            <div className="flex flex-wrap gap-4 text-xs sm:col-span-2"><label className="flex items-center gap-2"><input type="checkbox" checked={dtf} onChange={(event) => setDtf(event.target.checked)} />Apto para DTF</label><label className="flex items-center gap-2"><input type="checkbox" checked={uvDtf} onChange={(event) => setUvDtf(event.target.checked)} />Apto para UV DTF</label></div>
            <label className="text-xs font-semibold">Estado de licencia<select value={licenseStatus} onChange={(event) => setLicenseStatus(event.target.value)} className="mt-1 w-full rounded-lg border border-zinc-200 px-2 py-2 text-xs">{DESIGN_LICENSE_STATUSES.filter((item) => item.value !== "restricted").map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <label className="text-xs font-semibold">Procedencia<input value={provenance} maxLength={500} onChange={(event) => setProvenance(event.target.value)} placeholder="Archivo propio o fuente autorizada" className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs" /></label>
          </div>
          {importResults.length > 0 && <ul aria-label="Resultado de importación" className="mt-3 max-h-28 overflow-y-auto rounded-lg bg-zinc-50 p-2 text-[11px]">{importResults.map((result, index) => <li key={`${result.name}-${index}`} className="flex justify-between gap-2 py-1"><span className="truncate">{result.name}</span><span>{result.status}</span></li>)}</ul>}
          <button type="submit" disabled={importing || importResults.length > 0 && importResults.every((result) => result.status === "Importado")} className="mt-4 w-full rounded-xl bg-lime-400 px-4 py-3 text-sm font-black disabled:opacity-50">{importing ? "Importando…" : importResults.some((result) => result.status === "Importado") ? "Reintentar pendientes" : "Confirmar importación"}</button>
        </form>
      </div>}
    </section>
  );
}
