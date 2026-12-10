export default function UniversalProductModel({ model }) {
  const productName = model?.name || model?.id || "este producto";

  return (
    <div
      role="status"
      className="w-full max-w-md rounded-2xl border border-amber-300 bg-white p-5 text-center text-sm leading-relaxed text-gray-800 shadow-lg"
    >
      <strong className="block text-base text-gray-900">Vista 3D de referencia no disponible</strong>
      <span className="mt-2 block">
        Falta un modelo 3D propio y un mapeo de textura verificado para {productName}.
        La edición 2D utiliza únicamente las superficies informadas por el catálogo; esta vista no valida fabricación.
        El diseño todavía no está preparado para producción.
      </span>
    </div>
  );
}
