import { formatLength, getSurfacePhysicalDimensions } from "../utils/surfaceUtils.js";

export default function InformationalProductModels({ models = [], operationalModels = [] }) {
  const drafts = models.filter((model) => model.catalog_status === "draft");
  const verified = models.filter((model) => model.catalog_status === "verified");
  const enabled = operationalModels.filter((model) => Number(model.active) === 1
    && model.catalog_status === "production_enabled");
  const total = drafts.length + verified.length + enabled.length;
  if (!total) return null;

  return (
    <details className="mx-4 mt-2 rounded-xl border border-[#d7e7b7] bg-white px-3 py-2 text-xs text-gray-800">
      <summary className="cursor-pointer font-semibold text-[#526b18]">
        Catálogo de modelos ({total})
      </summary>
      <div className="mt-2 grid gap-3 md:grid-cols-3">
        {drafts.length > 0 && (
          <section aria-label="Modelos borrador">
            <h3 className="font-semibold">Borradores ({drafts.length})</h3>
            <ul className="mt-1 space-y-1">
              {drafts.map((model) => <li key={model.id}>{model.name} · sin superficies físicas verificadas</li>)}
            </ul>
          </section>
        )}
        {verified.length > 0 && (
          <section aria-label="Modelos con dimensiones verificadas">
            <h3 className="font-semibold">Dimensiones verificadas ({verified.length})</h3>
            <ul className="mt-1 space-y-2">
              {verified.map((model) => {
                const verifiedSurfaces = (model.print_surfaces || []).filter((surface) =>
                  surface.physicalDimensionsVerified === true && getSurfacePhysicalDimensions(surface));
                return (
                  <li key={model.id}>
                    <span>{model.name} · inactivo para producción</span>
                    {verifiedSurfaces.length > 0 && (
                      <ul className="ml-4 mt-1 list-disc text-gray-600">
                        {verifiedSurfaces.map((surface) => {
                          const dimensions = getSurfacePhysicalDimensions(surface);
                          const measurement = surface.diameterMm
                            ? `diámetro ${formatLength(dimensions.widthMm, "cm")} cm`
                            : `${formatLength(dimensions.widthMm, "cm")} × ${formatLength(dimensions.heightMm, "cm")} cm`;
                          return <li key={surface.id}>{surface.label || surface.id}: {measurement}</li>;
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {enabled.length > 0 && (
          <section aria-label="Modelos habilitados para producción">
            <h3 className="font-semibold">Habilitados para producción ({enabled.length})</h3>
            <ul className="mt-1 space-y-1">
              {enabled.map((model) => <li key={model.id}>{model.name} · Habilitado para producción</li>)}
            </ul>
          </section>
        )}
      </div>
      {drafts.length + verified.length > 0 && (
        <p className="mt-2 text-gray-600">Los borradores y verificados no habilitan acciones de fabricación.</p>
      )}
    </details>
  );
}
