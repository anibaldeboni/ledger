import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Client } from "../../bindings/ledger/internal/domain/models";
import { ClientFormDialog } from "../components/client-form-dialog";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { ErrorBanner } from "../components/error-banner";
import { ListToolbar, Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { RowActions } from "../components/row-actions";
import { StatePanel } from "../components/state-panel";
import { TableSurface } from "../components/table-surface";
import { Button } from "../components/ui/button";
import { Field, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import {
  filterClients,
  formatAddress,
  formatDocument,
  formatPhone,
} from "../lib/clients";
import { useActionError, useAsync, useSubmission } from "../lib/hooks";

export default function Clients() {
  const { t } = useTranslation();
  const clients = useAsync(async () => (await LedgerService.ListClients()) ?? [], []);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Client | null>(null);
  const [actionError, setActionError, clearActionError] = useActionError();
  const { busy, run } = useSubmission();

  const list = clients.data ?? [];
  const filtered = filterClients(list, search);

  function openCreate() {
    clearActionError();
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(client: Client) {
    clearActionError();
    setEditing(client);
    setFormOpen(true);
  }

  function handleSaved() {
    clients.reload();
  }

  async function remove() {
    const client = pendingDelete;
    if (!client) return;
    setPendingDelete(null);
    await run(async () => {
      clearActionError();
      try {
        await LedgerService.DeleteClient(client.id);
        clients.reload();
      } catch (e) {
        setActionError(e);
      }
    });
  }

  return (
    <Page>
      <PageHeader
        title={t("clients.title")}
        description={t("clients.description")}
        actions={
          <Button type="button" size="lg" onClick={openCreate}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("clients.create")}
          </Button>
        }
      />

      <ListToolbar>
        <Field className="w-full sm:max-w-sm">
          <FieldLabel htmlFor="clients-search">{t("clients.searchLabel")}</FieldLabel>
          <Input
            id="clients-search"
            name="clients-search"
            type="search"
            autoComplete="off"
            placeholder={t("clients.searchPlaceholder")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </Field>
      </ListToolbar>

      {clients.error ? <ErrorBanner>{clients.error}</ErrorBanner> : null}
      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}

      {clients.loading && !clients.data ? (
        <StatePanel message={t("clients.loading")} busy />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t("clients.emptyTitle")}
          description={t("clients.empty")}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title={t("clients.noResultsTitle")}
          description={t("clients.noResults", { term: search.trim() })}
        />
      ) : (
        <TableSurface className="overflow-hidden">
          <Table className="min-w-[44rem]">
            <TableCaption className="sr-only">{t("clients.title")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t("clients.table.name")}</TableHead>
                <TableHead className="w-40">{t("clients.table.document")}</TableHead>
                <TableHead className="w-40">{t("clients.table.phone")}</TableHead>
                <TableHead>{t("clients.table.address")}</TableHead>
                <TableHead className="w-14" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((client) => (
                <TableRow key={client.id}>
                  <TableCell className="font-medium">{client.name}</TableCell>
                  <TableCell className="tabular-nums">
                    {client.document ? formatDocument(client.document) : "—"}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {client.phone ? formatPhone(client.phone) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">
                    {formatAddress(client.address) || "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      <RowActions
                        label={t("settings.rowActions", { item: client.name })}
                        actions={[
                          {
                            label: t("common.edit"),
                            icon: Pencil,
                            onSelect: () => openEdit(client),
                          },
                          {
                            label: t("common.delete"),
                            icon: Trash2,
                            onSelect: () => setPendingDelete(client),
                            destructive: true,
                          },
                        ]}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableSurface>
      )}

      <ClientFormDialog
        open={formOpen}
        client={editing}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("settings.deleteTitle", { name: pendingDelete?.name ?? "" })}
        description={t("clients.deleteDescription")}
        confirmLabel={t("common.delete")}
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void remove()}
      />
    </Page>
  );
}
