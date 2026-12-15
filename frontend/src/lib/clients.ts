import type { Client, ClientAddress } from "../../bindings/ledger/internal/domain/models";

/** Keeps only ASCII digits, matching the backend normalization. */
export function normalizeDigits(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function formatDocument(document: string): string {
  const digits = normalizeDigits(document);
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  return digits;
}

export function formatPhone(phone: string): string {
  const digits = normalizeDigits(phone);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

export function formatZipCode(zipCode: string): string {
  const digits = normalizeDigits(zipCode);
  if (digits.length === 8) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return digits;
}

export function formatAddress(address: ClientAddress | null | undefined): string {
  if (!address) return "";
  const streetLine = [address.street, address.number].filter(Boolean).join(", ");
  const cityLine = [address.city, address.state].filter(Boolean).join(" - ");
  return [
    streetLine,
    address.complement,
    address.neighborhood,
    cityLine,
    formatZipCode(address.zipCode),
  ]
    .filter((part) => part && part.trim() !== "")
    .join(", ");
}

export function clientMatches(client: Client, query: string): boolean {
  const name = normalizeText(query.trim());
  const digits = normalizeDigits(query);
  if (!name && !digits) return true;
  if (name && normalizeText(client.name).includes(name)) return true;
  if (!digits) return false;
  return client.document.includes(digits) || client.phone.includes(digits);
}

/** Filters the client list by name substring or normalized CPF/phone digits. */
export function filterClients(clients: Client[], query: string): Client[] {
  if (!query.trim()) return clients;
  return clients.filter((client) => clientMatches(client, query));
}

/** True when the text looks like a CPF/phone query (digits plus common formatting). */
export function isDocumentOrPhoneQuery(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const digits = normalizeDigits(trimmed);
  if (digits.length < 4) return false;
  return trimmed.replace(/[0-9\s().+\-/]/g, "").length === 0;
}

/** True when a CPF/phone-like query matches the client's document or phone digits. */
export function matchesClientDocumentOrPhone(client: Client, query: string): boolean {
  if (!isDocumentOrPhoneQuery(query)) return false;
  const digits = normalizeDigits(query);
  return client.document.includes(digits) || client.phone.includes(digits);
}

export const emptyClientAddress = (): ClientAddress => ({
  zipCode: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
});
