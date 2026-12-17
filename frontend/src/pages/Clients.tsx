import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Client } from "../../bindings/ledger/internal/domain/models";
import { ClientFormDialog } from "../components/client-form-dialog";
import { ConfirmDialog } from "../components/confirm-dialog";
import { DataTable, type DataTableColumn } from "../components/data-table";
import { EmptyState } from "../components/empty-state";
import { ErrorBanner } from "../components/error-banner";
import { ListToolbar, Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { RowActions } from "../components/row-actions";
import { StatePanel } from "../components/state-panel";
import { Button } from "../components/ui/button";
import { Field, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import {
  filterClients,
  formatAddress,
  formatDocument,
  formatPhone,
} from "../lib/clients";
import { useActionError, useAsync, useSubmission } from "../lib/hooks";
import { prefKeys } from "../lib/prefs";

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

  const columns: DataTableColumn<Client>[] = [
    {
      id: "name",
      header: t("clients.table.name"),
      text: (client) => client.name,
      cellClassName: "font-medium",
    },
    {
      id: "document",
      header: t("clients.table.document"),
      text: (client) => (client.document ? formatDocument(client.document) : "—"),
      headClassName: "w-40",
      cellClassName: "tabular-nums",
    },
    {
      id: "phone",
      header: t("clients.table.phone"),
      text: (client) => (client.phone ? formatPhone(client.phone) : "—"),
      headClassName: "w-40",
      cellClassName: "tabular-nums",
    },
    {
      id: "address",
      header: t("clients.table.address"),
      text: (client) => formatAddress(client.address) || "—",
      cellClassName: "text-muted-foreground",
    },
    {
      id: "actions",
      header: null,
      cell: (client) => (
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
      ),
      headClassName: "w-16",
    },
  ];

  return (
    <Page className="md:h-full md:min-h-0">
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
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(client) => client.id}
          caption={t("clients.title")}
          pageSizeStorageKey={prefKeys.clientsTablePageSize}
          minWidthClassName="min-w-[44rem]"
          resetPageKey={search}
          pagination={{
            label: t("clients.pagination.label"),
            range: (start, end, total) =>
              t("clients.pagination.range", { start, end, total }),
            page: (page, pages) =>
              t("clients.pagination.page", { page, pages }),
            previous: t("clients.pagination.previous"),
            next: t("clients.pagination.next"),
            pageSizeLabel: t("clients.pagination.pageSize"),
            autoPageSizeLabel: t("clients.pagination.autoSize"),
          }}
        />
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
