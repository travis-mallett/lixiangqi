import type { Filter, Target } from 'lib/view/bookmark';
export { filters, type Filter, type Target } from 'lib/view/bookmark';
import { json, jsonHeader, xhrHeader } from 'lib/xhr';

export interface Bookmark {
  id: string;
  target: Target;
  title: string;
  name: string;
  notes: string;
  folders: string[];
  savedAt: number;
  editedAt: number;
  url?: string;
  fen?: string;
  variant?: string;
  sourceUrl?: string;
}

export interface Folder {
  id: string;
  name: string;
  description: string;
  count: number;
}

export interface Results {
  items: Bookmark[];
  folders: Folder[];
  total: number;
  all: number;
  unfiled: number;
}

export interface Query {
  type?: Filter;
  folder?: string;
  q: string;
  sort: 'date' | 'name' | 'edited';
  page: number;
}

function request<T = { ok: true }>(action: string, data: object, signal?: AbortSignal) {
  return json<T>('/api/bookmarks', {
    method: 'POST',
    headers: { ...jsonHeader, ...xhrHeader, 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ action, ...data }),
    signal,
  });
}

export const bookmarks = {
  list: (query: Query, signal: AbortSignal) => request<Results>('list', query, signal),
  summary: (targets: Target[]) => request<{ items: boolean[] }>('lookup', { targets, summary: true }),
  lookup: (target: Target) =>
    request<{ items: (Bookmark | null)[]; folders: Folder[] }>('lookup', { targets: [target] }),
  save: (target: Target) => request<{ item: Bookmark; created: boolean }>('save', { target }),
  edit: (item: Bookmark, name: string, notes: string, folders: string[]) =>
    request('edit', { id: item.id, name, notes, folders, ifEditedAt: item.editedAt }),
  remove: (ids: string[], ifEditedAt?: number) => request('remove', { ids, ifEditedAt }),
  assign: (ids: string[], folders: string[], remove: boolean) => request('assign', { ids, folders, remove }),
  folder: (id: string | undefined, name: string, description: string) =>
    request<{ folder: Folder }>('folder', { id, name, description }),
  deleteFolder: (id: string) => request('deleteFolder', { id }),
};
