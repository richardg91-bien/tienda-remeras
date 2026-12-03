import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import Products from "../components/Products.jsx";
import { products, CATEGORIES as STYLE_CATEGORIES } from "../data/products.js";
import { DESIGNER_CATALOG, DESIGNER_FAMILY_LABELS, getDesignerFamily, getCatalogModelLocation, getModelsForCatalogCategory, getModelsForCatalogSubcategory, getUnclassifiedCategoryModels } from "../data/designerCatalog.js";
import { listProductModels } from "../designer/utils/designerApi.js";
import { getProductSurfaces, getSurfacePhysicalDimensions } from "../designer/utils/surfaceUtils.js";
import { buildDesignerSelectionUrl } from "../lib/designerSelection.js";

function CatalogModelCard({ model }) {
  const surfaces = getProductSurfaces(model);
  const canEditSurface = surfaces.length > 0;
  const hasVerifiedDimensions = surfaces.some((surface) =>
    surface.physicalDimensionsVerified === true && getSurfacePhysicalDimensions(surface),
  );
  const isTshirt = model.id === "tee-classic";
  const designerFamily = getDesignerFamily(model);
  const identity = `${model.id || ""} ${model.name || ""}`;
  const isGarment = model.category === "textil" || /remera|camiseta|t-shirt|shirt|hoodie|buzo/i.test(identity);
  const isCap = /gorra|cap|hat/i.test(identity);

  return (
    <article className="flex min-h-64 flex-col rounded-2xl border border-[#e5e9dd] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#a3d635] hover:shadow-md">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#eff7df] text-[#527314]">
        <span className="material-symbols-outlined text-2xl" aria-hidden="true">
          {model.category === "textil" ? "checkroom" : "design_services"}
        </span>
      </div>
      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#64851c]">
        Modelo de catálogo
      </p>
      <h3 className="mt-1 text-lg font-bold text-[#20231b]">{model.name || model.id}</h3>
      {designerFamily && (
        <p className="mt-2 rounded-lg bg-[#f4f7ed] px-3 py-2 text-[10px] font-bold text-[#526d20]">
          Familia prevista: {DESIGNER_FAMILY_LABELS[designerFamily]}
          {designerFamily !== "garment" && " · pendiente de plantilla y geometría verificadas"}
        </p>
      )}
      <p className="mt-2 text-sm leading-6 text-gray-600">
        {canEditSurface
          ? `${surfaces.length} superficie${surfaces.length === 1 ? "" : "s"} declarada${surfaces.length === 1 ? "" : "s"} por el catálogo.`
          : "El catálogo todavía no informa superficies editables para este modelo."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold">
        <span className={`rounded-full px-2.5 py-1 ${canEditSurface ? "bg-[#eff7df] text-[#527314]" : "bg-amber-50 text-amber-800"}`}>
          {canEditSurface ? "Superficie 2D disponible" : "Edición 2D pendiente"}
        </span>
        <span className={`rounded-full px-2.5 py-1 ${isTshirt ? "bg-[#eff7df] text-[#527314]" : "bg-gray-100 text-gray-700"}`}>
          {isTshirt ? "Vista 3D disponible" : "Vista 3D pendiente"}
        </span>
        <span className={`rounded-full px-2.5 py-1 ${hasVerifiedDimensions ? "bg-[#eff7df] text-[#527314]" : "bg-amber-50 text-amber-800"}`}>
          {hasVerifiedDimensions ? "Dimensiones físicas verificadas" : "Dimensiones físicas pendientes de verificación"}
        </span>
        {isGarment && (
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">
            Patrón por piezas pendiente
          </span>
        )}
        {isCap && (
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">
            Paneles y visera 2D pendientes
          </span>
        )}
      </div>
      {canEditSurface ? (
        <Link
          to={buildDesignerSelectionUrl({ productRef: model.id })}
          className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#a3d635] px-4 py-3 text-xs font-extrabold text-[#20231b] transition hover:bg-[#b2e34b]"
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">design_services</span>
          Abrir diseñador 2D
        </Link>
      ) : (
        <p className="mt-auto rounded-xl border border-dashed border-gray-300 px-3 py-2 text-center text-xs text-gray-600">
          Pendiente de superficies en el catálogo
        </p>
      )}
    </article>
  );
}

function PendingProductCard({ name }) {
  return (
    <article className="flex min-h-52 flex-col rounded-2xl border border-dashed border-[#d6dec8] bg-[#fbfcf8] p-5">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-white text-[#64851c]">
        <span className="material-symbols-outlined text-2xl" aria-hidden="true">inventory_2</span>
      </div>
      <h3 className="text-base font-bold text-[#20231b]">{name}</h3>
      <p className="mt-2 text-sm leading-6 text-gray-600">
        Esta subcategoría está lista para recibir modelos reales. No se muestran productos ni plantillas de demostración como si fueran de producción.
      </p>
      <span className="mt-auto pt-4 text-[10px] font-bold uppercase tracking-wider text-[#64851c]">
        Modelo pendiente
      </span>
    </article>
  );
}

function CatalogNavigation({ category, subcategory, onBack }) {
  return (
    <div className="mb-8 flex flex-wrap items-center gap-2 text-sm">
      <button
        type="button"
        onClick={() => onBack("categories")}
        className={`font-semibold ${category ? "text-[#64851c] hover:underline" : "text-[#20231b]"}`}
      >
        Catálogo
      </button>
      {category && (
        <>
          <span aria-hidden="true" className="text-gray-400">/</span>
          <button
            type="button"
            onClick={() => onBack("subcategories")}
            className={`font-semibold ${subcategory ? "text-[#64851c] hover:underline" : "text-[#20231b]"}`}
          >
            {category.label}
          </button>
        </>
      )}
      {subcategory && (
        <>
          <span aria-hidden="true" className="text-gray-400">/</span>
          <span className="font-semibold text-[#20231b]">{subcategory.label}</span>
        </>
      )}
    </div>
  );
}

export default function Catalogo() {
  const [categoryId, setCategoryId] = useState(null);
  const [subcategoryId, setSubcategoryId] = useState(null);
  const [productModels, setProductModels] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState("");
  const [activeStyle, setActiveStyle] = useState("Todos");
  const [sortBy, setSortBy] = useState("default");
  const [search, setSearch] = useState("");
  const [aiOnly, setAiOnly] = useState(false);

  useEffect(() => {
    let active = true;
    listProductModels()
      .then((models) => {
        if (active) setProductModels(models);
      })
      .catch((error) => {
        if (active) setModelsError(error.message);
      })
      .finally(() => {
        if (active) setModelsLoading(false);
      });
    return () => { active = false; };
  }, []);

  const category = DESIGNER_CATALOG.find((item) => item.id === categoryId);
  const subcategory = category?.subcategories.find((item) => item.id === subcategoryId);
  const unclassifiedModels = category
    ? getUnclassifiedCategoryModels(productModels, category.id)
    : [];
  const subcategoryModels = category && subcategory
    ? getModelsForCatalogSubcategory(productModels, category.id, subcategory.id)
    : [];
  const storeCollection = useMemo(() => subcategoryId === "remeras-adultas"
    ? products.filter((product) => product.productRef === "tee-classic")
    : [], [subcategoryId]);
  const visibleStoreProducts = useMemo(() => {
    let list = [...storeCollection];
    if (activeStyle !== "Todos") list = list.filter((product) => product.category === activeStyle);
    if (aiOnly) list = list.filter((product) => product.aiAnalyzed);
    if (search.trim()) {
      const query = search.trim().toLowerCase();
      list = list.filter((product) =>
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query) ||
        product.tags.some((tag) => tag.toLowerCase().includes(query)),
      );
    }
    switch (sortBy) {
      case "price-asc": return list.sort((a, b) => a.price - b.price);
      case "price-desc": return list.sort((a, b) => b.price - a.price);
      case "rating": return list.sort((a, b) => b.rating - a.rating);
      case "new": return list.sort((a, b) => Number(b.isNew) - Number(a.isNew));
      default: return list;
    }
  }, [storeCollection, activeStyle, aiOnly, search, sortBy]);

  const openCategory = (id) => {
    setCategoryId(id);
    setSubcategoryId(null);
    setSearch("");
  };
  const openSubcategory = (id) => {
    setSubcategoryId(id);
    setActiveStyle("Todos");
    setAiOnly(false);
    setSortBy("default");
    setSearch("");
  };
  const goBack = (level) => {
    if (level === "categories") {
      setCategoryId(null);
      setSubcategoryId(null);
    } else {
      setSubcategoryId(null);
    }
    setSearch("");
  };

  return (
    <main className="min-h-screen bg-white text-[#20231b]">
      <header className="border-b border-[#e5e9dd] bg-gradient-to-br from-white via-white to-[#f4f9e9]">
        <div className="mx-auto max-w-7xl px-5 py-12 md:px-8 md:py-16">
          <p className="text-xs font-extrabold uppercase tracking-[0.24em] text-[#64851c]">
            ANATHEL DESIGN · catálogo
          </p>
          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl md:text-5xl">
            Diseñá más que una remera
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-gray-600 md:text-base">
            Explorá por familia, elegí una subcategoría y personalizá los modelos que ya tienen superficies verificadas en el catálogo.
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-8 md:px-8 md:py-10">
        <CatalogNavigation
          category={category}
          subcategory={subcategory}
          onBack={goBack}
        />

        {modelsError && (
          <p role="status" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            No se pudieron cargar los modelos del catálogo: {modelsError}. Se conservan las prendas de la colección existente; las demás familias no se completan con datos ficticios.
          </p>
        )}

        {!category && (
          <section aria-labelledby="catalog-categories-heading">
            <div className="mb-5 flex items-end justify-between gap-4">
              <div>
                <h2 id="catalog-categories-heading" className="text-xl font-extrabold">Elegí una categoría</h2>
                <p className="mt-1 text-sm text-gray-600">Primero la familia, después el producto.</p>
              </div>
              {modelsLoading && <span className="text-xs text-gray-500">Consultando catálogo…</span>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DESIGNER_CATALOG.map((item, index) => {
                const modelCount = getModelsForCatalogCategory(productModels, item.id).length;
                const collectionCount = item.id === "indumentaria"
                  ? products.filter((product) => product.productRef === "tee-classic").length
                  : 0;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    onClick={() => openCategory(item.id)}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.04 }}
                    className="group flex min-h-48 flex-col rounded-2xl border border-[#e5e9dd] bg-white p-5 text-left shadow-sm transition hover:-translate-y-1 hover:border-[#a3d635] hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#64851c]"
                    aria-label={`${item.label}, ${item.subcategories.length} subcategorías`}
                  >
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#eff7df] text-[#527314] transition group-hover:bg-[#a3d635]">
                      <span className="material-symbols-outlined text-2xl" aria-hidden="true">{item.icon}</span>
                    </span>
                    <span className="mt-5 text-lg font-extrabold">{item.label}</span>
                    <span className="mt-1 text-sm text-gray-600">{item.description}</span>
                    <span className="mt-auto flex items-center justify-between pt-4 text-xs font-bold text-[#64851c]">
                      <span>{item.subcategories.length} subcategorías</span>
                      <span className="text-right">
                        {collectionCount > 0 && <span className="block">{collectionCount} artículos</span>}
                        {modelCount > 0 && <span className="block">{modelCount} modelos base</span>}
                        {collectionCount === 0 && modelCount === 0 && <span>Explorar</span>}
                      </span>
                    </span>
                  </motion.button>
                );
              })}
            </div>
            {unmappedModels(productModels).length > 0 && (
              <section className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5" aria-labelledby="unmapped-models-heading">
                <h2 id="unmapped-models-heading" className="font-bold text-amber-950">Modelos sin familia verificada</h2>
                <p className="mt-1 text-sm text-amber-900">
                  No se asignan automáticamente para evitar clasificar un producto por suposiciones.
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {unmappedModels(productModels).map((model) => <CatalogModelCard key={model.id} model={model} />)}
                </div>
              </section>
            )}
          </section>
        )}

        {category && !subcategory && (
          <section aria-labelledby="catalog-subcategories-heading">
            <div className="mb-5">
              <h2 id="catalog-subcategories-heading" className="text-xl font-extrabold">{category.label}</h2>
              <p className="mt-1 text-sm text-gray-600">Elegí una subcategoría para ver los modelos y productos disponibles.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {category.subcategories.map((item) => {
                const modelCount = getModelsForCatalogSubcategory(productModels, category.id, item.id).length;
                const collectionCount = item.id === "remeras-adultas"
                  ? products.filter((product) => product.productRef === "tee-classic").length
                  : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openSubcategory(item.id)}
                    className="flex items-center gap-4 rounded-xl border border-[#e5e9dd] bg-white p-4 text-left transition hover:border-[#a3d635] hover:bg-[#fbfdf6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#64851c]"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#eff7df] text-[#527314]">
                      <span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{item.label}</span>
                      <span className="mt-1 block text-xs text-gray-600">
                        {modelsLoading ? "Cargando disponibilidad…" : `${modelCount + collectionCount} disponibles`}
                      </span>
                    </span>
                    <span className="material-symbols-outlined text-gray-400" aria-hidden="true">chevron_right</span>
                  </button>
                );
              })}
            </div>
            {unclassifiedModels.length > 0 && (
              <section className="mt-8" aria-labelledby="unclassified-heading">
                <h3 id="unclassified-heading" className="mb-3 text-sm font-bold text-gray-700">
                  Modelos de {category.label.toLowerCase()} sin subcategoría verificada
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {unclassifiedModels.map((model) => <CatalogModelCard key={model.id} model={model} />)}
                </div>
              </section>
            )}
          </section>
        )}

        {category && subcategory && (
          <section aria-labelledby="catalog-products-heading">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 id="catalog-products-heading" className="text-xl font-extrabold">{subcategory.label}</h2>
                <p className="mt-1 text-sm text-gray-600">
                  {subcategoryModels.length + storeCollection.length} productos/modelos disponibles
                </p>
              </div>
            </div>

            {storeCollection.length > 0 && (
              <div className="mb-8 space-y-4">
                <h3 className="text-base font-bold">Colección disponible</h3>
                <div className="flex flex-wrap gap-2">
                  {STYLE_CATEGORIES.map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setActiveStyle(style)}
                      aria-pressed={activeStyle === style}
                      className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                        activeStyle === style
                          ? "border-[#a3d635] bg-[#eff7df] text-[#20231b]"
                          : "border-[#e5e9dd] bg-white text-gray-600 hover:border-[#a3d635]"
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAiOnly((value) => !value)}
                    aria-pressed={aiOnly}
                    className="rounded-full border border-[#e5e9dd] px-3 py-1.5 text-xs font-bold text-gray-600 hover:border-[#a3d635]"
                  >
                    {aiOnly ? "Solo IA · activo" : "Solo IA"}
                  </button>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Buscar en esta subcategoría…"
                    aria-label="Buscar productos"
                    className="min-w-0 flex-1 rounded-xl border border-[#dfe5d3] bg-white px-4 py-2.5 text-sm text-[#20231b] outline-none focus:border-[#64851c]"
                  />
                  <select
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value)}
                    className="rounded-xl border border-[#dfe5d3] bg-white px-3 py-2.5 text-sm"
                    aria-label="Ordenar por"
                  >
                    <option value="default">Relevancia</option>
                    <option value="new">Más nuevos</option>
                    <option value="rating">Mejor rating</option>
                    <option value="price-asc">Precio: menor</option>
                    <option value="price-desc">Precio: mayor</option>
                  </select>
                </div>
                <p className="text-xs font-semibold text-gray-500" aria-live="polite">
                  {visibleStoreProducts.length} productos de colección
                </p>
                <Products products={visibleStoreProducts} title="" />
              </div>
            )}

            {subcategoryModels.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {subcategoryModels.map((model) => <CatalogModelCard key={model.id} model={model} />)}
              </div>
            )}

            {!modelsLoading && subcategoryModels.length === 0 && storeCollection.length === 0 && (
              <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <PendingProductCard name={subcategory.label} />
              </div>
            )}
            {modelsLoading && subcategoryModels.length === 0 && (
              <p role="status" className="rounded-xl border border-[#e5e9dd] bg-[#fbfcf8] p-5 text-sm text-gray-600">
                Consultando modelos disponibles…
              </p>
            )}
          </section>
        )}

        <div className="mt-12 rounded-2xl border border-[#e5e9dd] bg-[#f7faef] p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#64851c]">Diseñador 2D/3D</p>
            <p className="mt-1 text-lg font-bold">Cada producto muestra su disponibilidad real.</p>
            <p className="mt-1 text-sm text-gray-600">Los patrones y vistas 3D no disponibles quedan marcados como pendientes.</p>
          </div>
          <Link to="/disenar" className="mt-4 inline-flex items-center justify-center rounded-xl border border-[#8cb52b] px-4 py-3 text-xs font-bold text-[#527314] transition hover:bg-[#eff7df] sm:mt-0">
            Abrir diseñador
          </Link>
        </div>
      </div>
    </main>
  );
}

function unmappedModels(models) {
  return models.filter((model) => !getCatalogModelLocation(model));
}
