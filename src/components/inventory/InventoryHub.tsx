"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Download,
  Loader2,
  Package,
  Plus,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { formatINR } from "@/lib/fees/calc";
import {
  ASSET_CATEGORIES,
  ASSET_CONDITIONS,
  MAINTENANCE_TYPES,
  STOCK_CATEGORIES,
  type AssetItem,
  type AssetMaintenanceItem,
  type StockItemRecord,
  type StockTransactionItem,
} from "@/types/sprint4d";

const CONDITION_STYLE: Record<string, string> = {
  excellent: "bg-emerald-50 text-emerald-700 border-emerald-200",
  good: "bg-sky-50 text-sky-700 border-sky-200",
  fair: "bg-amber-50 text-amber-700 border-amber-200",
  needs_repair: "bg-orange-50 text-orange-700 border-orange-200",
  damaged: "bg-rose-50 text-rose-700 border-rose-200",
  retired: "bg-slate-100 text-slate-600 border-slate-200",
};

export function InventoryHub() {
  const { profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";
  const canEdit =
    profile.role === "school_admin" ||
    profile.role === "staff" ||
    profile.role === "accountant";

  const [tab, setTab] = useState<"assets" | "maintenance" | "stock">("assets");
  const [loadedTabs, setLoadedTabs] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Assets state
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [assetOptions, setAssetOptions] = useState<
    { id: string; asset_code: string; name: string }[]
  >([]);
  const [assetKpis, setAssetKpis] = useState({
    totalAssets: 0,
    totalValuation: 0,
    needsRepair: 0,
  });
  const [suggestedAssetCode, setSuggestedAssetCode] = useState("AST-001");
  const [assetCat, setAssetCat] = useState("all");
  const [assetCond, setAssetCond] = useState("all");
  const [assetLoading, setAssetLoading] = useState(false);

  // Maintenance state
  const [maintenance, setMaintenance] = useState<AssetMaintenanceItem[]>([]);
  const [maintKpis, setMaintKpis] = useState({
    scheduled: 0,
    inProgress: 0,
    totalSpend: 0,
  });
  const [maintLoading, setMaintLoading] = useState(false);

  // Stock state
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [stockTxns, setStockTxns] = useState<StockTransactionItem[]>([]);
  const [stockKpis, setStockKpis] = useState({
    totalSkus: 0,
    lowStockCount: 0,
    expiringSoonCount: 0,
    valuation: 0,
  });
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [suggestedStockCode, setSuggestedStockCode] = useState("STK-001");
  const [stockLoading, setStockLoading] = useState(false);

  // Modals
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [maintModalOpen, setMaintModalOpen] = useState(false);
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [moveModal, setMoveModal] = useState<{
    item: StockItemRecord;
    txn_type: "in" | "out" | "adjustment";
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [assetForm, setAssetForm] = useState({
    asset_code: "AST-001",
    name: "",
    category: "furniture",
    location: "",
    quantity: 1,
    purchase_date: getTodayIstString(),
    purchase_cost: "",
    vendor_name: "",
    condition: "good",
    warranty_until: "",
    notes: "",
  });

  const [maintForm, setMaintForm] = useState({
    asset_id: "",
    maintenance_date: getTodayIstString(),
    maintenance_type: "repair",
    vendor_name: "",
    cost: "",
    status: "in_progress",
    next_due_date: "",
    notes: "",
    mark_needs_repair: true,
  });

  const [stockForm, setStockForm] = useState({
    item_code: "STK-001",
    name: "",
    category: "stationery",
    unit: "pcs",
    current_qty: "0",
    min_stock_level: "5",
    unit_price: "0",
    location: "",
    expiry_date: "",
  });

  const [moveForm, setMoveForm] = useState({
    quantity: "",
    unit_price: "",
    txn_date: getTodayIstString(),
    party_or_dept: "",
    reference_no: "",
    remarks: "",
  });

  const loadAssets = useCallback(async () => {
    setAssetLoading(true);
    setError(null);
    try {
      const p = new URLSearchParams();
      if (assetCat !== "all") p.set("category", assetCat);
      if (assetCond !== "all") p.set("condition", assetCond);
      const res = await fetch(`/api/school/inventory/assets?${p}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        assets?: AssetItem[];
        kpis?: {
          totalAssets: number;
          totalValuation: number;
          needsRepair: number;
        };
        suggestedCode?: string;
        error?: string;
      };
      if (!res.ok || !json.assets) {
        setError(json.error || "Failed to load assets.");
        return;
      }
      setAssets(json.assets);
      if (json.kpis) setAssetKpis(json.kpis);
      if (json.suggestedCode) setSuggestedAssetCode(json.suggestedCode);
      setLoadedTabs((t) => ({ ...t, assets: true }));
    } finally {
      setAssetLoading(false);
    }
  }, [assetCat, assetCond]);

  const loadMaintenance = useCallback(async () => {
    setMaintLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/school/inventory/maintenance", {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        records?: AssetMaintenanceItem[];
        kpis?: { scheduled: number; inProgress: number; totalSpend: number };
        assets?: { id: string; asset_code: string; name: string }[];
        error?: string;
      };
      if (!res.ok || !json.records) {
        setError(json.error || "Failed to load maintenance logs.");
        return;
      }
      setMaintenance(json.records);
      if (json.kpis) setMaintKpis(json.kpis);
      if (json.assets) setAssetOptions(json.assets);
      setLoadedTabs((t) => ({ ...t, maintenance: true }));
    } finally {
      setMaintLoading(false);
    }
  }, []);

  const loadStock = useCallback(async () => {
    setStockLoading(true);
    setError(null);
    try {
      const [itemsRes, txnsRes] = await Promise.all([
        fetch("/api/school/inventory/stock", { cache: "no-store" }),
        fetch("/api/school/inventory/stock/transactions", { cache: "no-store" }),
      ]);
      const itemsJson = (await itemsRes.json().catch(() => ({}))) as {
        items?: StockItemRecord[];
        kpis?: {
          totalSkus: number;
          lowStockCount: number;
          expiringSoonCount?: number;
          valuation: number;
        };
        suggestedCode?: string;
        error?: string;
      };
      const txnsJson = (await txnsRes.json().catch(() => ({}))) as {
        transactions?: StockTransactionItem[];
      };
      if (!itemsRes.ok || !itemsJson.items) {
        setError(itemsJson.error || "Failed to load stock items.");
        return;
      }
      setStockItems(itemsJson.items);
      if (itemsJson.kpis) {
        setStockKpis({
          totalSkus: itemsJson.kpis.totalSkus,
          lowStockCount: itemsJson.kpis.lowStockCount,
          expiringSoonCount: itemsJson.kpis.expiringSoonCount ?? 0,
          valuation: itemsJson.kpis.valuation,
        });
      }
      if (itemsJson.suggestedCode) setSuggestedStockCode(itemsJson.suggestedCode);
      setStockTxns(txnsJson.transactions ?? []);
      setLoadedTabs((t) => ({ ...t, stock: true }));
    } finally {
      setStockLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "assets") void loadAssets();
    else if (tab === "maintenance" && !loadedTabs.maintenance)
      void loadMaintenance();
    else if (tab === "stock" && !loadedTabs.stock) void loadStock();
  }, [tab, loadedTabs.maintenance, loadedTabs.stock, loadAssets, loadMaintenance, loadStock]);

  async function handleAddAsset(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/inventory/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...assetForm,
          quantity: Number(assetForm.quantity) || 1,
          purchase_cost: Number(assetForm.purchase_cost) || 0,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to add asset.");
        return;
      }
      setNoticeMsg("Asset added.");
      setAssetModalOpen(false);
      await loadAssets();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleAddMaintenance(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/inventory/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...maintForm,
          cost: Number(maintForm.cost) || 0,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to log maintenance.");
        return;
      }
      setNoticeMsg("Maintenance logged.");
      setMaintModalOpen(false);
      await Promise.all([loadMaintenance(), loadedTabs.assets ? loadAssets() : Promise.resolve()]);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCompleteMaintenance(rec: AssetMaintenanceItem) {
    const res = await fetch(`/api/school/inventory/maintenance/${rec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "completed", restore_good: true }),
    });
    if (res.ok) {
      setNoticeMsg(`Marked maintenance completed & restored ${rec.asset_code} to Good.`);
      await Promise.all([loadMaintenance(), loadedTabs.assets ? loadAssets() : Promise.resolve()]);
    }
  }

  async function handleAddStockItem(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/inventory/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...stockForm,
          current_qty: Number(stockForm.current_qty) || 0,
          min_stock_level: Number(stockForm.min_stock_level) || 0,
          unit_price: Number(stockForm.unit_price) || 0,
          expiry_date: stockForm.expiry_date.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to add stock item.");
        return;
      }
      setNoticeMsg("Stock item added.");
      setStockModalOpen(false);
      await loadStock();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleStockMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!moveModal) return;
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/inventory/stock/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_id: moveModal.item.id,
          txn_type: moveModal.txn_type,
          quantity: Number(moveForm.quantity) || 0,
          unit_price: Number(moveForm.unit_price) || 0,
          txn_date: moveForm.txn_date,
          party_or_dept: moveForm.party_or_dept,
          reference_no: moveForm.reference_no,
          remarks: moveForm.remarks,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        current_qty?: number;
      };
      if (!res.ok) {
        setError(json.error || "Failed to record stock movement.");
        return;
      }
      setNoticeMsg(
        `Updated ${moveModal.item.name} — new balance: ${json.current_qty} ${moveModal.item.unit}.`
      );
      setMoveModal(null);
      await loadStock();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(kind: "assets" | "maintenance" | "stock", id: string) {
    if (!window.confirm("Delete this record permanently?")) return;
    const res = await fetch(`/api/school/inventory/${kind}/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNoticeMsg("Deleted.");
      if (kind === "assets") await loadAssets();
      else if (kind === "maintenance") await loadMaintenance();
      else await loadStock();
    }
  }

  async function exportAssets() {
    if (assets.length === 0) return;
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(
      assets.map((a) => ({
        Code: a.asset_code,
        Name: a.name,
        Category: a.category,
        Location: a.location ?? "",
        Quantity: a.quantity,
        "Unit Cost (INR)": a.purchase_cost,
        "Total Value (INR)": a.purchase_cost * a.quantity,
        Condition: a.condition,
        Vendor: a.vendor_name ?? "",
        "Warranty Until": a.warranty_until ?? "",
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "School Assets");
    XLSX.writeFile(wb, `school-assets-${getTodayIstString()}.xlsx`);
  }

  async function exportStock() {
    if (stockItems.length === 0) return;
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(
      stockItems.map((s) => ({
        Code: s.item_code,
        Item: s.name,
        Category: s.category,
        Unit: s.unit,
        "Current Qty": s.current_qty,
        "Min Level": s.min_stock_level,
        "Unit Price (INR)": s.unit_price,
        "Valuation (INR)": s.current_qty * s.unit_price,
        "Low Stock": s.isLowStock ? "YES" : "NO",
        "Expiry Date": s.expiry_date ?? "",
        Location: s.location ?? "",
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Stock Ledger");
    XLSX.writeFile(wb, `stock-inventory-${getTodayIstString()}.xlsx`);
  }

  const today = getTodayIstString();

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Assets &amp; Inventory Hub
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Track school fixed assets, repair maintenance logs, and store consumables with low-stock alerts.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              if (tab === "assets") {
                setAssetForm((f) => ({ ...f, asset_code: suggestedAssetCode, name: "" }));
                setAssetModalOpen(true);
              } else if (tab === "maintenance") {
                setMaintForm((f) => ({
                  ...f,
                  asset_id: assetOptions[0]?.id ?? assets[0]?.id ?? "",
                }));
                setMaintModalOpen(true);
              } else {
                setStockForm((f) => ({
                  ...f,
                  item_code: suggestedStockCode,
                  name: "",
                  expiry_date: "",
                }));
                setStockModalOpen(true);
              }
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            {tab === "assets"
              ? "Add Asset"
              : tab === "maintenance"
              ? "Log Maintenance"
              : "Add Stock Item"}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab("assets")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            tab === "assets"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Package className="h-3.5 w-3.5" />
          School Assets
        </button>
        <button
          type="button"
          onClick={() => setTab("maintenance")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            tab === "maintenance"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Wrench className="h-3.5 w-3.5" />
          Asset Maintenance
        </button>
        <button
          type="button"
          onClick={() => setTab("stock")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            tab === "stock"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Boxes className="h-3.5 w-3.5" />
          Stock &amp; Store Ledger
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* TAB 1: Assets */}
      {tab === "assets" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Total Items</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {assetKpis.totalAssets}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Total Asset Value</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-indigo-700">
                {formatINR(assetKpis.totalValuation)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Needs Repair / Damaged</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-rose-700">
                {assetKpis.needsRepair}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
              <select
                value={assetCat}
                onChange={(e) => setAssetCat(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Categories</option>
                {ASSET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace("_", " ").toUpperCase()}
                  </option>
                ))}
              </select>
              <select
                value={assetCond}
                onChange={(e) => setAssetCond(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Conditions</option>
                {ASSET_CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c.replace("_", " ").toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void exportAssets()}
              disabled={assets.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Assets (.xlsx)
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            {assetLoading ? (
              <div className="divide-y divide-[var(--border)] p-4" aria-busy="true">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between gap-4 py-3">
                    <SkeletonBar className="h-3.5 w-40" />
                    <SkeletonBar className="h-3.5 w-24" />
                    <SkeletonBar className="h-3.5 w-20" />
                    <SkeletonBar className="h-6 w-16 rounded-full" />
                  </div>
                ))}
              </div>
            ) : assets.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500">
                No assets registered yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Code / Asset</th>
                      <th className="px-4 py-3">Category / Location</th>
                      <th className="px-4 py-3 text-right">Qty × Cost</th>
                      <th className="px-4 py-3">Condition</th>
                      <th className="px-4 py-3">Warranty</th>
                      {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assets.map((a) => {
                      const warrantyExpired =
                        a.warranty_until && a.warranty_until < today;
                      return (
                        <tr key={a.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-xs">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                              {a.asset_code}
                            </span>
                            <p className="mt-1 font-semibold text-slate-900">
                              {a.name}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="capitalize font-medium text-slate-700">
                              {a.category.replace("_", " ")}
                            </p>
                            <p className="text-slate-400">
                              {a.location || "Unassigned"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right text-xs tabular-nums">
                            <p className="font-bold text-slate-900">
                              {formatINR(a.purchase_cost * a.quantity)}
                            </p>
                            <p className="text-slate-500">
                              {a.quantity} × {formatINR(a.purchase_cost)}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                                CONDITION_STYLE[a.condition] ?? CONDITION_STYLE.good
                              }`}
                            >
                              {a.condition.replace("_", " ")}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums">
                            {a.warranty_until ? (
                              <span
                                className={
                                  warrantyExpired
                                    ? "font-semibold text-rose-600"
                                    : "text-emerald-700"
                                }
                              >
                                {warrantyExpired ? "Expired " : "Until "}
                                {formatShortDate(a.warranty_until)}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          {isAdmin && (
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => void handleDelete("assets", a.id)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Maintenance */}
      {tab === "maintenance" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Scheduled</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
                {maintKpis.scheduled}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">In Progress</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
                {maintKpis.inProgress}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Total Maintenance Spend</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {formatINR(maintKpis.totalSpend)}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            {maintLoading ? (
              <div className="divide-y divide-[var(--border)] p-4" aria-busy="true">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between gap-4 py-3">
                    <SkeletonBar className="h-3.5 w-36" />
                    <SkeletonBar className="h-3.5 w-44" />
                    <SkeletonBar className="h-3.5 w-20" />
                  </div>
                ))}
              </div>
            ) : maintenance.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500">
                No maintenance records yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Asset</th>
                      <th className="px-4 py-3">Type / Date</th>
                      <th className="px-4 py-3">Vendor / Notes</th>
                      <th className="px-4 py-3 text-right">Cost</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {maintenance.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-xs">
                          <p className="font-semibold text-slate-900">{m.asset_name}</p>
                          <p className="font-mono text-[10px] text-slate-500">{m.asset_code}</p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="capitalize font-medium text-slate-700">
                            {m.maintenance_type}
                          </p>
                          <p className="tabular-nums text-slate-400">
                            {formatShortDate(m.maintenance_date)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">
                          {m.vendor_name && <p className="font-medium">{m.vendor_name}</p>}
                          {m.notes && <p className="text-slate-500">{m.notes}</p>}
                        </td>
                        <td className="px-4 py-3 text-right text-xs font-bold tabular-nums text-slate-900">
                          {formatINR(m.cost)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-slate-700">
                            {m.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEdit && m.status !== "completed" && (
                              <button
                                type="button"
                                onClick={() => void handleCompleteMaintenance(m)}
                                className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                Complete
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void handleDelete("maintenance", m.id)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Stock & Store Ledger */}
      {tab === "stock" && (() => {
        const visibleStockItems = stockItems.filter((it) => {
          if (lowStockOnly && !it.isLowStock) return false;
          if (expiringOnly && !it.isExpiringSoon && !it.isExpired) return false;
          return true;
        });
        return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Total SKUs</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {stockKpis.totalSkus}
              </p>
            </div>
            <div
              className={`rounded-2xl border p-4 shadow-sm ${
                stockKpis.lowStockCount > 0
                  ? "border-rose-200 bg-rose-50/70"
                  : "border-slate-200/80 bg-white"
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                <span>Low Stock Alerts</span>
                {stockKpis.lowStockCount > 0 && (
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                )}
              </div>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  stockKpis.lowStockCount > 0 ? "text-rose-700" : "text-emerald-700"
                }`}
              >
                {stockKpis.lowStockCount}
              </p>
            </div>
            <div
              className={`rounded-2xl border p-4 shadow-sm ${
                stockKpis.expiringSoonCount > 0
                  ? "border-amber-200 bg-amber-50/70"
                  : "border-slate-200/80 bg-white"
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                <span>Expiring ≤ 30d</span>
                {stockKpis.expiringSoonCount > 0 && (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                )}
              </div>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  stockKpis.expiringSoonCount > 0 ? "text-amber-700" : "text-emerald-700"
                }`}
              >
                {stockKpis.expiringSoonCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Stock Valuation</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-indigo-700">
                {formatINR(stockKpis.valuation)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={lowStockOnly}
                onClick={() => setLowStockOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  lowStockOnly
                    ? "border-rose-600 bg-rose-600 text-white shadow-xs"
                    : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Low Stock Only ({stockKpis.lowStockCount})
              </button>
              <button
                type="button"
                aria-pressed={expiringOnly}
                onClick={() => setExpiringOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  expiringOnly
                    ? "border-amber-600 bg-amber-600 text-white shadow-xs"
                    : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                }`}
              >
                Expiring ≤ 30d ({stockKpis.expiringSoonCount})
              </button>
            </div>
            <button
              type="button"
              onClick={() => void exportStock()}
              disabled={stockItems.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Stock (.xlsx)
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            {stockLoading ? (
              <div className="divide-y divide-[var(--border)] p-4" aria-busy="true">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between gap-4 py-3">
                    <SkeletonBar className="h-3.5 w-40" />
                    <SkeletonBar className="h-3.5 w-24" />
                    <SkeletonBar className="h-3.5 w-16" />
                  </div>
                ))}
              </div>
            ) : visibleStockItems.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500">
                {lowStockOnly || expiringOnly
                  ? "No stock items match the selected alert filter."
                  : "No stock items added yet."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Expiry</th>
                      <th className="px-4 py-3 text-right">Available</th>
                      <th className="px-4 py-3 text-right">Unit Price</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleStockItems.map((it) => (
                      <tr
                        key={it.id}
                        className={`hover:bg-slate-50/70 ${
                          it.isExpired
                            ? "bg-rose-50/35"
                            : it.isExpiringSoon
                              ? "bg-amber-50/35"
                              : ""
                        }`}
                      >
                        <td className="px-4 py-3 text-xs">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                            {it.item_code}
                          </span>
                          <p className="mt-1 font-semibold text-slate-900">{it.name}</p>
                        </td>
                        <td className="px-4 py-3 text-xs capitalize text-slate-600">
                          {it.category.replace("_", " ")}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums">
                          {it.expiry_date ? (
                            <div className="space-y-0.5">
                              <span
                                className={
                                  it.isExpired
                                    ? "font-bold text-rose-700"
                                    : it.isExpiringSoon
                                      ? "font-bold text-amber-800"
                                      : "text-slate-600"
                                }
                              >
                                {formatShortDate(it.expiry_date)}
                              </span>
                              {it.isExpired ? (
                                <span className="block w-fit rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                  Expired
                                </span>
                              ) : it.isExpiringSoon ? (
                                <span className="block w-fit rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  Expiring Soon
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          <div className="flex flex-col items-end gap-1">
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-bold ${
                                it.isLowStock
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {it.current_qty} {it.unit}
                            </span>
                            {it.isLowStock && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                Low Stock · Min {it.min_stock_level}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums text-slate-700">
                          {formatINR(it.unit_price)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMoveForm({
                                      quantity: "",
                                      unit_price: String(it.unit_price),
                                      txn_date: getTodayIstString(),
                                      party_or_dept: "",
                                      reference_no: "",
                                      remarks: "",
                                    });
                                    setMoveModal({ item: it, txn_type: "in" });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  <ArrowDownLeft className="h-3 w-3" />
                                  In (+)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMoveForm({
                                      quantity: "",
                                      unit_price: String(it.unit_price),
                                      txn_date: getTodayIstString(),
                                      party_or_dept: "",
                                      reference_no: "",
                                      remarks: "",
                                    });
                                    setMoveModal({ item: it, txn_type: "out" });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                                >
                                  <ArrowUpRight className="h-3 w-3" />
                                  Out (-)
                                </button>
                              </>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void handleDelete("stock", it.id)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Movements */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="text-sm font-bold text-slate-900">
                Recent Stock Movements
              </h2>
            </div>
            {stockTxns.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">
                No stock movements recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Item</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5 text-right">Qty</th>
                      <th className="px-4 py-2.5">Party / Dept</th>
                      <th className="px-4 py-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stockTxns.slice(0, 30).map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2.5 tabular-nums text-slate-500">
                          {formatShortDate(t.txn_date)}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">
                          {t.item_name}{" "}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({t.item_code})
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              t.txn_type === "in"
                                ? "bg-emerald-50 text-emerald-700"
                                : t.txn_type === "out"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-sky-50 text-sky-700"
                            }`}
                          >
                            {t.txn_type}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums text-slate-900">
                          {t.txn_type === "in" ? "+" : t.txn_type === "out" ? "-" : "="}
                          {t.quantity} {t.unit}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {t.party_or_dept || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">
                          {t.remarks || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Add Asset Modal */}
      {assetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setAssetModalOpen(false)}
        >
          <form
            onSubmit={handleAddAsset}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">Add School Asset</h2>
              <button
                type="button"
                onClick={() => setAssetModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Asset Code *
                <input
                  required
                  value={assetForm.asset_code}
                  onChange={(e) =>
                    setAssetForm((f) => ({ ...f, asset_code: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Category
                <select
                  value={assetForm.category}
                  onChange={(e) =>
                    setAssetForm((f) => ({ ...f, category: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                >
                  {ASSET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c.replace("_", " ").toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Asset Name *
                <input
                  required
                  value={assetForm.name}
                  onChange={(e) =>
                    setAssetForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="e.g., Epson Projector EB-X49"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Quantity *
                <input
                  type="number"
                  min={1}
                  required
                  value={assetForm.quantity}
                  onChange={(e) =>
                    setAssetForm((f) => ({
                      ...f,
                      quantity: Number(e.target.value),
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Unit Cost (₹)
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={assetForm.purchase_cost}
                  onChange={(e) =>
                    setAssetForm((f) => ({ ...f, purchase_cost: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Location
                <input
                  value={assetForm.location}
                  onChange={(e) =>
                    setAssetForm((f) => ({ ...f, location: e.target.value }))
                  }
                  placeholder="e.g., Computer Lab 1"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Condition
                <select
                  value={assetForm.condition}
                  onChange={(e) =>
                    setAssetForm((f) => ({ ...f, condition: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                >
                  {ASSET_CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {c.replace("_", " ").toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Purchase Date
                <input
                  type="date"
                  value={assetForm.purchase_date}
                  onChange={(e) =>
                    setAssetForm((f) => ({ ...f, purchase_date: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Warranty Until
                <input
                  type="date"
                  value={assetForm.warranty_until}
                  onChange={(e) =>
                    setAssetForm((f) => ({ ...f, warranty_until: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setAssetModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Asset
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Log Maintenance Modal */}
      {maintModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setMaintModalOpen(false)}
        >
          <form
            onSubmit={handleAddMaintenance}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <h2 className="text-lg font-bold text-slate-900">
              Log Asset Maintenance
            </h2>
            <div className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Asset *
                <select
                  required
                  value={maintForm.asset_id}
                  onChange={(e) =>
                    setMaintForm((f) => ({ ...f, asset_id: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                >
                  <option value="">Select asset...</option>
                  {(assetOptions.length > 0 ? assetOptions : assets).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.asset_code} — {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Type
                  <select
                    value={maintForm.maintenance_type}
                    onChange={(e) =>
                      setMaintForm((f) => ({
                        ...f,
                        maintenance_type: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    {MAINTENANCE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Status
                  <select
                    value={maintForm.status}
                    onChange={(e) =>
                      setMaintForm((f) => ({ ...f, status: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Cost (₹)
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={maintForm.cost}
                    onChange={(e) =>
                      setMaintForm((f) => ({ ...f, cost: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Vendor
                  <input
                    value={maintForm.vendor_name}
                    onChange={(e) =>
                      setMaintForm((f) => ({ ...f, vendor_name: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                Notes
                <textarea
                  rows={2}
                  value={maintForm.notes}
                  onChange={(e) =>
                    setMaintForm((f) => ({ ...f, notes: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              {maintForm.status === "in_progress" && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={maintForm.mark_needs_repair}
                    onChange={(e) =>
                      setMaintForm((f) => ({
                        ...f,
                        mark_needs_repair: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  Update asset condition to &ldquo;Needs Repair&rdquo;
                </label>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMaintModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Save Log
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Stock Item Modal */}
      {stockModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setStockModalOpen(false)}
        >
          <form
            onSubmit={handleAddStockItem}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <h2 className="text-lg font-bold text-slate-900">Add Stock Item</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-slate-700">
                Item Code *
                <input
                  required
                  value={stockForm.item_code}
                  onChange={(e) =>
                    setStockForm((f) => ({ ...f, item_code: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Category
                <select
                  value={stockForm.category}
                  onChange={(e) =>
                    setStockForm((f) => ({ ...f, category: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                >
                  {STOCK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c.replace("_", " ").toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700 col-span-2">
                Item Name *
                <input
                  required
                  value={stockForm.name}
                  onChange={(e) =>
                    setStockForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="e.g., Whiteboard Marker (Blue)"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Unit
                <input
                  value={stockForm.unit}
                  onChange={(e) =>
                    setStockForm((f) => ({ ...f, unit: e.target.value }))
                  }
                  placeholder="pcs / box / ream"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Unit Price (₹)
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={stockForm.unit_price}
                  onChange={(e) =>
                    setStockForm((f) => ({ ...f, unit_price: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Opening Qty
                <input
                  type="number"
                  min={0}
                  value={stockForm.current_qty}
                  onChange={(e) =>
                    setStockForm((f) => ({ ...f, current_qty: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Min Alert Qty
                <input
                  type="number"
                  min={0}
                  value={stockForm.min_stock_level}
                  onChange={(e) =>
                    setStockForm((f) => ({
                      ...f,
                      min_stock_level: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 col-span-2">
                Expiry Date (Optional — for consumables / lab / medical)
                <input
                  type="date"
                  value={stockForm.expiry_date}
                  onChange={(e) =>
                    setStockForm((f) => ({
                      ...f,
                      expiry_date: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStockModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Save Item
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Movement Modal */}
      {moveModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setMoveModal(null)}
        >
          <form
            onSubmit={handleStockMovement}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <h2 className="text-lg font-bold text-slate-900">
              {moveModal.txn_type === "in"
                ? "Stock In (+)"
                : moveModal.txn_type === "out"
                ? "Stock Out (-)"
                : "Adjust Stock Count"}
            </h2>
            <p className="text-xs text-slate-500">
              {moveModal.item.name} · Available:{" "}
              <strong className="tabular-nums">
                {moveModal.item.current_qty} {moveModal.item.unit}
              </strong>
            </p>
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Quantity ({moveModal.item.unit}) *
                  <input
                    type="number"
                    required
                    min={moveModal.txn_type === "adjustment" ? 0 : 0.01}
                    step="0.01"
                    value={moveForm.quantity}
                    onChange={(e) =>
                      setMoveForm((f) => ({ ...f, quantity: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Date
                  <input
                    type="date"
                    value={moveForm.txn_date}
                    onChange={(e) =>
                      setMoveForm((f) => ({ ...f, txn_date: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                {moveModal.txn_type === "in" ? "Supplier / Vendor" : "Issued To / Dept"}
                <input
                  value={moveForm.party_or_dept}
                  onChange={(e) =>
                    setMoveForm((f) => ({ ...f, party_or_dept: e.target.value }))
                  }
                  placeholder={
                    moveModal.txn_type === "in"
                      ? "e.g., Apex Stationery"
                      : "e.g., Class 6TH / Science Lab"
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Remarks / Reference
                <input
                  value={moveForm.remarks}
                  onChange={(e) =>
                    setMoveForm((f) => ({ ...f, remarks: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveModal(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white ${
                  moveModal.txn_type === "in"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                Confirm Movement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
