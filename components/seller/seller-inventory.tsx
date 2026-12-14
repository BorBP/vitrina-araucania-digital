"use client";

import { Archive, CirclePlus, Pencil } from "lucide-react";
import { useState } from "react";
import { SellerProductForm } from "@/components/seller/seller-product-form";
import {
  clp,
  type Category,
  type Product,
  type ProductInput,
} from "@/lib/types";

/** Inventario del local con tabla de piezas, alta/edición y archivado. */
export function SellerInventory({
  products,
  categories,
  busy,
  onClearError,
  onSave,
  onArchive,
}: {
  products: Product[];
  categories: Category[];
  busy: boolean;
  onClearError: () => void;
  onSave: (input: ProductInput, target: Product | "new") => Promise<boolean>;
  onArchive: (id: string) => void;
}) {
  const [form, setForm] = useState<Product | "new" | null>(null);

  return (
    <>
      <div className="panel-subhead">
        <div>
          <h2>Productos de tu local</h2>
          <p>
            {products.filter((p) => p.active).length} publicados ·{" "}
            {products.reduce((sum, p) => sum + (p.active ? p.stock : 0), 0)}{" "}
            unidades disponibles
          </p>
        </div>
        <button className="button primary" onClick={() => setForm("new")}>
          <CirclePlus size={17} /> Nuevo producto
        </button>
      </div>
      {form && (
        <SellerProductForm
          key={form === "new" ? "new" : form.id}
          product={form === "new" ? undefined : form}
          categories={categories}
          busy={busy}
          close={() => {
            setForm(null);
            onClearError();
          }}
          save={(input) => {
            void onSave(input, form).then((ok) => {
              if (ok) setForm(null);
            });
          }}
        />
      )}
      <div className="surface table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pieza</th>
              <th>Precio</th>
              <th>Stock</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>
                  <span className="table-product">
                    <img src={p.image} width={45} height={39} alt="" />
                    <span>
                      <strong>{p.name}</strong>
                      <small>{p.category?.name ?? p.material}</small>
                    </span>
                  </span>
                </td>
                <td>{clp(p.price)}</td>
                <td>{p.stock}</td>
                <td>
                  <span
                    className={
                      "status-pill " + (p.active ? "completed" : "paid")
                    }
                  >
                    {p.active ? "Publicado" : "Archivado"}
                  </span>
                </td>
                <td>
                  <div className="table-actions">
                    <button
                      className="icon-button"
                      title="Editar"
                      aria-label={"Editar " + p.name}
                      onClick={() => setForm(p)}
                    >
                      <Pencil size={17} />
                    </button>
                    {p.active && (
                      <button
                        className="icon-button"
                        title="Archivar"
                        aria-label={"Archivar " + p.name}
                        disabled={busy}
                        onClick={() => onArchive(p.id)}
                      >
                        <Archive size={17} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
