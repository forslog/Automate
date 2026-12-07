import React, { useState } from 'react';
import { Copy, Plus, Search, Trash2, Check } from 'lucide-react';
import { createInitialDeviceState, resolveSnippetText } from '../engine/executor';
import type { TextSnippet } from '../engine/types';

interface SnippetsLibraryViewProps {
  snippets: TextSnippet[];
  onAddSnippet: (snippet: TextSnippet) => void;
  onUpdateSnippet: (snippet: TextSnippet) => void;
  onDeleteSnippet: (snippetId: string) => void;
}

const CATEGORIES = ['Tous', 'Social', 'Web', 'CRM', 'Messagerie', 'Notes', 'Personnalisé'];

export const SnippetsLibraryView: React.FC<SnippetsLibraryViewProps> = ({
  snippets,
  onAddSnippet,
  onUpdateSnippet,
  onDeleteSnippet,
}) => {
  const [filterCategory, setFilterCategory] = useState('Tous');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(snippets[0]?.id ?? '');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Messagerie');
  const [newContent, setNewContent] = useState('');
  const [formError, setFormError] = useState('');

  const filteredSnippets = snippets.filter((sn) => {
    const matchCategory =
      filterCategory === 'Tous' || sn.category === filterCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchSearch =
      !q ||
      sn.title.toLowerCase().includes(q) ||
      sn.content.toLowerCase().includes(q);
    return matchCategory && matchSearch;
  });

  const activeSnippet = snippets.find((s) => s.id === selectedId) ?? null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) {
      setFormError('Le titre et le contenu du texte prédéfini sont requis.');
      return;
    }
    setFormError('');
    const created: TextSnippet = {
      id: `snip_${Date.now()}`,
      title: newTitle.trim(),
      category: newCategory,
      content: newContent.trim(),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    onAddSnippet(created);
    setSelectedId(created.id);
    setNewTitle('');
    setNewContent('');
  };

  const handleCopyPreview = async (snippet: TextSnippet) => {
    const resolved = resolveSnippetText(
      snippet.content,
      createInitialDeviceState()
    );
    try {
      await navigator.clipboard.writeText(resolved);
      setCopiedId(snippet.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard fallback ignored if blocked in headless frame
    }
  };

  const insertVariable = (token: string) => {
    if (activeSnippet) {
      onUpdateSnippet({
        ...activeSnippet,
        content: `${activeSnippet.content}${activeSnippet.content ? ' ' : ''}${token}`,
        updatedAt: new Date().toISOString().slice(0, 10),
      });
    } else {
      setNewContent((prev) => `${prev}${prev ? ' ' : ''}${token}`);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Search, Category Filters & Snippets List */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden flex flex-col">
        <div className="p-4 border-b border-slate-200 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Textes prédéfinis ({snippets.length})
            </h2>
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Rechercher un texte prédéfini"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un modèle..."
              className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-1 p-1 bg-slate-100 rounded-xl sm:rounded-lg">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterCategory === cat
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filteredSnippets.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Aucun texte prédéfini ne correspond à ce filtre.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[360px] sm:max-h-[460px] overflow-y-auto">
            {filteredSnippets.map((snippet) => {
              const isSelected = snippet.id === selectedId;
              return (
                <div
                  key={snippet.id}
                  className={`px-4 py-3 flex items-start justify-between gap-2 transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(snippet.id)}
                    className="flex-1 min-w-0 text-left py-0.5"
                  >
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {snippet.title}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {snippet.category} · Mis à jour {snippet.updatedAt}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                      {snippet.content}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSnippet(snippet.id)}
                    aria-label={`Supprimer le texte ${snippet.title}`}
                    className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-slate-400 hover:text-red-600 rounded-xl sm:rounded-lg hover:bg-red-50 shrink-0"
                  >
                    <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Column: Active Snippet Editor + New Snippet Form */}
      <div className="lg:col-span-7 flex flex-col gap-5 sm:gap-6">
        {activeSnippet && (
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Édition du modèle sélectionné
                </h3>
                <p className="text-xs text-slate-500">
                  Injecté via ClipboardManager et ACTION_SET_TEXT sur Android
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyPreview(activeSnippet)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 self-start sm:self-auto"
              >
                {copiedId === activeSnippet.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {copiedId === activeSnippet.id
                    ? 'Copié'
                    : 'Copier l’aperçu'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="edit-snippet-title"
                  className="text-xs font-medium text-slate-700"
                >
                  Titre du modèle
                </label>
                <input
                  id="edit-snippet-title"
                  type="text"
                  value={activeSnippet.title}
                  onChange={(e) =>
                    onUpdateSnippet({
                      ...activeSnippet,
                      title: e.target.value,
                      updatedAt: new Date().toISOString().slice(0, 10),
                    })
                  }
                  className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="edit-snippet-category"
                  className="text-xs font-medium text-slate-700"
                >
                  Catégorie
                </label>
                <select
                  id="edit-snippet-category"
                  value={activeSnippet.category}
                  onChange={(e) =>
                    onUpdateSnippet({
                      ...activeSnippet,
                      category: e.target.value,
                    })
                  }
                  className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                >
                  {CATEGORIES.filter((c) => c !== 'Tous').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label
                  htmlFor="edit-snippet-content"
                  className="text-xs font-medium text-slate-700"
                >
                  Contenu du texte prédéfini
                </label>
                <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-1.5">
                  {['{{date}}', '{{heure}}', '{{compteur}}', '{{presse_papier}}'].map(
                    (varToken) => (
                      <button
                        key={varToken}
                        type="button"
                        onClick={() => insertVariable(varToken)}
                        className="min-h-[34px] sm:min-h-0 px-2.5 py-1 sm:py-0.5 text-[11px] font-mono text-blue-700 bg-blue-50 border border-blue-200 rounded-lg sm:rounded hover:bg-blue-100 whitespace-nowrap shrink-0"
                      >
                        + {varToken}
                      </button>
                    )
                  )}
                </div>
              </div>
              <textarea
                id="edit-snippet-content"
                rows={3}
                value={activeSnippet.content}
                onChange={(e) =>
                  onUpdateSnippet({
                    ...activeSnippet,
                    content: e.target.value,
                    updatedAt: new Date().toISOString().slice(0, 10),
                  })
                }
                className="px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg">
              <div className="text-xs font-medium text-slate-500 mb-1">
                Rendu dynamique résolu :
              </div>
              <div className="text-sm text-slate-900 break-words">
                {resolveSnippetText(
                  activeSnippet.content,
                  createInitialDeviceState()
                )}
              </div>
            </div>
          </div>
        )}

        {/* Create New Snippet Form */}
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Ajouter un nouveau texte prédéfini
          </h3>

          {formError && (
            <div
              role="alert"
              className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="new-snippet-title"
                className="text-xs font-medium text-slate-700"
              >
                Titre
              </label>
              <input
                id="new-snippet-title"
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex. Relance devis client"
                className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="new-snippet-category"
                className="text-xs font-medium text-slate-700"
              >
                Catégorie
              </label>
              <select
                id="new-snippet-category"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              >
                {CATEGORIES.filter((c) => c !== 'Tous').map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="new-snippet-content"
              className="text-xs font-medium text-slate-700"
            >
              Texte à copier / coller
            </label>
            <textarea
              id="new-snippet-content"
              rows={3}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Bonjour, suite à notre échange du {{date}}..."
              className="px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-xl sm:rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enregistrer le modèle</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
