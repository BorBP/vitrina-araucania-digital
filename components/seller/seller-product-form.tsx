"use client";

import { Camera, FilePenLine, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ErrorState } from "@/components/shell";
import { api } from "@/lib/client";
import { rutas } from "@/lib/contrato";
import type { Category, Product, ProductInput } from "@/lib/types";

/** Formulario para crear o editar una pieza del local, con foto y borrador de descripción. */
export function SellerProductForm({
  product,
  categories,
  close,
  save,
  busy,
}: {
  product?: Product;
  categories: Category[];
  close: () => void;
  save: (input: ProductInput) => void;
  busy: boolean;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [material, setMaterial] = useState(product?.material ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [image, setImage] = useState(product?.image ?? "");
  const [note, setNote] = useState("");
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");

  async function generate() {
    if (!name.trim() || !material.trim()) {
      setError("Escribe el nombre y el material primero.");
      return;
    }
    setError("");
    setWorking("description");
    try {
      const result = await api(rutas.descripcion, {
        name,
        material,
        detail: description,
      });
      setDescription(result.answer);
      setNote(
        result.source === "ia"
          ? "Borrador con IA. Revísalo antes de publicar."
          : "Borrador a partir de tus datos. Revísalo antes de publicar.",
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setWorking("");
    }
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.append("image", file);
    setWorking("image");
    setError("");
    try {
      setImage((await api(rutas.subirFoto, form)).url);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setWorking("");
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    save({
      name,
      material,
      description,
      image,
      category_id: String(values.get("category_id")),
      price: Number(values.get("price")),
      stock: Number(values.get("stock")),
      active: values.get("active") === "on",
    });
  }

  return (
    <form className="surface edit-form" onSubmit={submit}>
      <header>
        <h3>{product ? "Editar " + product.name : "Nuevo producto"}</h3>
        <button
          type="button"
          className="icon-button"
          onClick={close}
          aria-label="Cerrar editor"
        >
          <X size={20} />
        </button>
      </header>
      <div className="form-fields">
        <label>
          Nombre de la pieza
          <input
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Material
          <input
            required
            maxLength={100}
            value={material}
            onChange={(e) => setMaterial(e.target.value)}
          />
        </label>
        <label>
          Categoría
          <select
            required
            name="category_id"
            defaultValue={product?.category_id ?? ""}
          >
            <option value="">Elige una categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Precio ($)
          <input
            type="number"
            name="price"
            required
            min={1}
            max={10000000}
            defaultValue={product?.price}
          />
        </label>
        <label>
          Stock
          <input
            type="number"
            name="stock"
            required
            min={0}
            max={100000}
            defaultValue={product?.stock ?? 0}
          />
        </label>
        <label className="file-field">
          <span>
            <Camera size={16} /> Foto principal
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={(e) => void upload(e.target.files?.[0])}
          />
        </label>
      </div>
      {image && (
        <img
          className="edit-preview"
          src={image}
          width={90}
          height={70}
          alt="Vista previa de la foto del producto"
        />
      )}
      <div className="field">
        <label htmlFor="product-description">Descripción</label>
        <textarea
          id="product-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
          maxLength={3000}
          rows={4}
          placeholder="Cuenta cómo hiciste la pieza y qué la distingue."
        />
      </div>
      <div className="edit-ai">
        <button
          className="button secondary small"
          type="button"
          disabled={Boolean(working)}
          onClick={generate}
        >
          <FilePenLine size={16} />{" "}
          {working === "description"
            ? "Preparando borrador…"
            : "Generar descripción"}
        </button>
        {note && <p role="status">{note}</p>}
      </div>
      <label className="check-row">
        <input
          type="checkbox"
          name="active"
          defaultChecked={product?.active ?? true}
        />{" "}
        Publicar en el catálogo
      </label>
      {error && <ErrorState text={error} />}
      <div className="actions">
        <button
          className="button primary"
          type="submit"
          disabled={busy || Boolean(working)}
        >
          {busy ? "Guardando…" : "Guardar producto"}
        </button>
        <button className="button secondary" type="button" onClick={close}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
