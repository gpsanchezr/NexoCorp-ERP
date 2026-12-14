"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCOP } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";

const COLORS = ["#2f6bfa", "#7a3ff2", "#1fa64c", "#e2960f", "#d92c2c"];
const EXPENSE_TYPES = ["Arriendo", "Servicios", "Nómina", "Otros"];

function normalizeExpenseType(value: string) {
  const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  if (["arriend", "alquiler", "renta", "arrendamiento"].some((term) => normalized.includes(term))) return "Arriendo";
  if (["servicio", "energia", "agua", "luz", "internet", "telefono", "publico", "publica", "gas"].some((term) => normalized.includes(term))) return "Servicios";
  if (["nomina", "salario", "sueldo", "sueldos", "remuneracion", "personal", "empleado", "honorario"].some((term) => normalized.includes(term))) return "Nómina";
  return "Otros";
}

export function GastosOperativos({ expenses, businessId }: { expenses: { type: string; amount: number }[]; businessId: string }) {
  const router = useRouter();
  const [type, setType] = useState(EXPENSE_TYPES[0]);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const categoryNames = ["Arriendo", "Servicios", "Nómina", "Otros"];
  const grouped = categoryNames
    .map((name) => ({ name, value: expenses.filter((expense) => normalizeExpenseType(expense.type) === name).reduce((sum, expense) => sum + expense.amount, 0) }))
    .filter((entry) => entry.value > 0);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = Number(amount.replace(/\D/g, ""));
    if (!value || value <= 0) {
      setFeedback({ type: "error", message: "Ingresa un valor mayor que cero." });
      return;
    }
    if (!businessId) {
      setFeedback({ type: "error", message: "No se encontró el negocio asociado a tu usuario." });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const { error } = await createClient().from("operating_expenses").insert({
        business_id: businessId,
        expense_type: type,
        description: description.trim() || null,
        amount: value,
      });
      if (error) throw error;

      setDescription("");
      setAmount("");
      setFeedback({ type: "success", message: "Gasto guardado correctamente." });
      router.refresh();
    } catch (error) {
      setFeedback({
        type: "error",
        message: error instanceof Error ? error.message : "No se pudo guardar el gasto.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Gastos Operativos Fijos</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-6 sm:grid-cols-2">
        <div className="flex items-center gap-4">
          <div className="relative h-36 w-36 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={grouped} dataKey="value" nameKey="name" innerRadius={42} outerRadius={64} paddingAngle={3}>
                  {grouped.map((entry, i) => (
                    <Cell key={entry.name} fill={COLORS[i % COLORS.length]} stroke="none" />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => formatCOP(Number(v))} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[10px] font-medium uppercase tracking-wide text-ink-400">Total</span>
              <span className="text-sm font-bold text-ink-900">{formatCOP(total)}</span>
            </div>
          </div>
          <ul className="space-y-1.5 text-sm">
            {grouped.length === 0 ? (
              <li className="text-ink-400">Aún no hay gastos registrados.</li>
            ) : (
              grouped.map((g, i) => (
                <li key={g.name} className="flex items-center gap-2 text-ink-600">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                  {g.name}
                  <span className="ml-auto font-semibold text-ink-800">{formatCOP(g.value)}</span>
                </li>
              ))
            )}
          </ul>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="expense-type">Tipo de gasto</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger id="expense-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="expense-amount">Valor</Label>
              <Input
                id="expense-amount"
                inputMode="numeric"
                placeholder="350000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="expense-desc">Descripción</Label>
            <Input
              id="expense-desc"
              placeholder="Ej. Factura de energía"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          {feedback && (
            <p
              role={feedback.type === "error" ? "alert" : "status"}
              aria-live="polite"
              className={`text-sm ${feedback.type === "error" ? "text-danger-600" : "text-success-700"}`}
            >
              {feedback.message}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={isSaving}>
            {isSaving ? "Guardando..." : "Guardar"}
          </Button>
          <p className="text-right text-xs text-ink-400">
            Total gastos fijos: <span className="font-semibold text-ink-700">{formatCOP(total)}</span>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
