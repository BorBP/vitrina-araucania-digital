"use client";

import Link from "next/link";
import {
  Archive,
  ArrowRight,
  BadgeDollarSign,
  Boxes,
  Camera,
  ChartNoAxesColumn,
  CirclePlus,
  Package,
  Pencil,
  FilePenLine,
  Store,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { OrderList } from "@/components/orders";
import { ErrorState, Loading, useStore } from "@/components/shell";
import { api, useResource } from "@/lib/client";
import { rutas, type Ok, type Ruta } from "@/lib/contrato";
import {
  clp,
  type Category,
  type Order,
  type Product,
  type ProductInput,
} from "@/lib/types";

const tabs = [
  ["inventory", "Productos", Boxes],
  ["orders", "Pedidos", Package],
  ["sales", "Ventas", ChartNoAxesColumn],
] as const;

export default function SellerPage() {
  const { user, ready, notify } = useStore();
  const { data, error, refresh } = useResource(
    user?.role === "vendedor" ? rutas.vendedor : null,
  );
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("inventory");
  const [form, setForm] = useState<Product | "new" | null>(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  async function mutate<Body>(
    path: Ruta<Ok, Body>,
    body: Body,
    notice: string,
    closeForm = false,
  ) {
    setFailed("");
    setBusy(true);
    try {
      await api(path, body);
      refresh();
      if (closeForm) setForm(null);
      notify(notice);
    } catch (error) {
      setFailed((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wrap interior panel-page">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <span>Panel del vendedor</span>
      </p>
      <div className="page-heading">
        <p className="eyebrow">
          <Store size={17} /> TU LOCAL
        </p>
        <h1>Panel del vendedor</h1>
        <p>
          {data?.seller.name ?? "Gestiona tus fichas, pedidos y ventas."}
          {data ? " · " + data.seller.commune : ""}
        </p>
      </div>
      {!ready ? (
        <Loading />
      ) : user?.role !== "vendedor" ? (
        <div className="empty">
          <p>Ingresa con una cuenta de vendedor.</p>
          <Link className="button primary" href="/acceso">
            Ir al acceso <ArrowRight size={17} />
          </Link>
        </div>
      ) : error ? (
        <ErrorState text={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <div className="dashboard-layout">
          <aside
            className="dashboard-sidebar"
            aria-label="Secciones del vendedor"
          >
            <p>{data.seller.name}</p>
            {tabs.map(([name, label, Icon]) => (
              <button
                key={name}
                aria-pressed={tab === name}
                className={tab === name ? "on" : ""}
                onClick={() => {
                  setTab(name);
                  setFailed("");
                  setForm(null);
                }}
              >
                <Icon size={18} /> {label}
              </button>
            ))}
            <Link className="arrow-link" href={"/locales/" + data.seller.id}>
              Ver mi vitrina <ArrowRight size={16} />
            </Link>
          </aside>
          <div className="dashboard-body">
            {failed && <ErrorState text={failed} />}
            {tab === "inventory" && (
              <>
                <div className="panel-subhead">
                  <div>
                    <h2>Productos de tu local</h2>
                    <p>
                      {data.products.filter((p) => p.active).length} publicados
                      ·{" "}
                      {data.products.reduce(
                        (sum, p) => sum + (p.active ? p.stock : 0),
                        0,
                      )}{" "}
                      unidades disponibles
                    </p>
                  </div>
                  <button
                    className="button primary"
                    onClick={() => setForm("new")}
                  >
                    <CirclePlus size={17} /> Nuevo producto
                  </button>
                </div>
                {form && (
                  <ProductForm
                    key={form === "new" ? "new" : form.id}
                    product={form === "new" ? undefined : form}
                    categories={data.categories}
                    busy={busy}
                    close={() => {
                      setForm(null);
                      setFailed("");
                    }}
                    save={(input) =>
                      void mutate(
                        rutas.guardarPieza,
                        {
                          ...input,
                          id: form === "new" ? undefined : form.id,
                          expected_stock:
                            form === "new" ? undefined : form.stock,
                        },
                        "Producto guardado.",
                        true,
                      )
                    }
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
                      {data.products.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <span className="table-product">
                              <img src={p.image} alt="" />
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
                                "status-pill " +
                                (p.active ? "completed" : "paid")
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
                                  onClick={() =>
                                    void mutate(
                                      rutas.guardarPieza,
                                      { id: p.id, archive: true },
                                      "Producto archivado.",
                                    )
                                  }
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
            )}
            {tab === "orders" && (
              <>
                <div className="panel-subhead">
                  <div>
                    <h2>Pedidos recibidos</h2>
                    <p>Actualiza el estado según el avance de la entrega.</p>
                  </div>
                </div>
                <OrderList
                  orders={data.orders}
                  seller
                  onNext={(id, status) => {
                    if (!busy)
                      void mutate(
                        rutas.estadoPedido,
                        { id, status },
                        "Estado actualizado.",
                      );
                  }}
                />
              </>
            )}
            {tab === "sales" && <Sales orders={data.orders} />}
          </div>
        </div>
      )}
    </div>
  );
}

function ProductForm({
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
function Sales({ orders }: { orders: Order[] }) {
  const sales = orders.reduce((sum, o) => sum + o.subtotal, 0);
  const fees = orders.reduce((sum, o) => sum + o.commission, 0);
  return (
    <>
      <div className="panel-subhead">
        <div>
          <h2>Ventas del local</h2>
          <p>Montos de pedidos simulados en pesos chilenos.</p>
        </div>
      </div>
      <div className="kpi-grid seller-kpis">
        {[
          ["Venta de piezas", clp(sales)],
          ["Comisión de la vitrina", clp(fees)],
          ["Ingreso por piezas", clp(sales - fees)],
          ["Pedidos", orders.length],
        ].map(([label, value]) => (
          <article key={label} className="surface kpi">
            <BadgeDollarSign size={19} />
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <OrderList orders={orders} seller />
    </>
  );
}
