// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import designerReducer from "../store/designerSlice.js";
import SizeSelectorModal from "./SizeSelectorModal.jsx";

const { addItem, openCart } = vi.hoisted(() => ({
  addItem: vi.fn(),
  openCart: vi.fn(),
}));

vi.mock("../hooks/useCanvas.jsx", () => ({
  useCanvas: () => ({
    activeCanvas: { getObjects: () => [], toDataURL: vi.fn() },
  }),
}));

vi.mock("../../context/CartContext.jsx", () => ({
  useCart: () => ({ addItem, openCart }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderModal(enabled) {
  const store = configureStore({ reducer: { designer: designerReducer } });
  render(
    <Provider store={store}>
      <SizeSelectorModal frontCanvas={null} backCanvas={null} enabled={enabled} />
    </Provider>,
  );
}

describe("SizeSelectorModal catalog gating", () => {
  it("ignores direct add-to-cart events when the active model is a demo", () => {
    renderModal(false);

    document.dispatchEvent(new CustomEvent("studio:addToCart"));

    expect(screen.queryByRole("heading", { name: "Elegí tu talle" })).toBeNull();
    expect(addItem).not.toHaveBeenCalled();
    expect(openCart).not.toHaveBeenCalled();
  });

  it("continues to allow cart actions for enabled catalog models", async () => {
    renderModal(true);

    document.dispatchEvent(new CustomEvent("studio:addToCart"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Elegí tu talle" })).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "M" }));
    fireEvent.click(screen.getByRole("button", { name: /Agregar talle/i }));

    await waitFor(() => expect(addItem).toHaveBeenCalledOnce());
  });
});
