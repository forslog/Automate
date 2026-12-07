import React, { useState } from 'react';
import { Check, ChevronDown, Copy, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { createInitialDeviceState, resolveSnippetText } from '../engine/executor';
import { draftReplyWithGemini } from '../engine/geminiService';
import type { GeminiSettings, TextSnippet } from '../engine/types';

interface SnippetsLibraryViewProps {
  snippets: TextSnippet[];
  onAddSnippet: (snippet: TextSnippet) => void;
  onUpdateSnippet: (snippet: TextSnippet) => void;
  onDeleteSnippet: (snippetId: string) => void;
  geminiSettings: GeminiSettings;
  onNotify?: (message: string) => void;
}

const CATEGORIES = ['Tous', 'Social', 'Web', 'CRM', 'Messagerie', 'Notes', 'Personnalisé'];
const VARIABLE_TOKENS = ['{{date}}', '{{heure}}', '{{compteur}}', '{{presse_papier}}'];

export const SnippetsLibraryView: React.FC<SnippetsLibraryViewProps> = ({
  snippets,
  onAddSnippet,
  onUpdateSnippet,
  onDeleteSnippet,
  geminiSettings,
  onNotify,
}) => {
  const [filterCategory, setFilterCategory] = useState('Tous');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(snippets[0]?.id ?? '');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Messagerie');
  const [newContent, setNewContent] = useState('');
  const [formError, setFormError] = useState('');
  const [aiDraftingId, setAiDraftingId] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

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
    setShowCreateForm(false);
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

  const handleAiImproveSnippet = async (snippet: TextSnippet) => {
    setAiDraftingId(snippet.id);
    setAiError(null);
    try {
      const result = await draftReplyWithGemini(
        {
          prompt: `Rédige ou améliore un message court pour le modèle "${snippet.title}" (catégorie ${snippet.category}).`,
          contextText: snippet.content,
        },
        geminiSettings
      );
      onUpdateSnippet({
        ...snippet,
        content: result.reply,
        updatedAt: new Date().toISOString().slice(0, 10),
      });
      onNotify?.(
        result.usedKey === 'fallback'
          ? 'Texte généré via la clé de secours Gemini'
          : 'Texte amélioré avec Gemini'
      );
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Échec de génération Gemini.'
      );
    } finally {
      setAiDraftingId(null);
    }
  };

  const handleAiDraftNew = async () => {
    if (!newTitle.trim() && !newContent.trim()) {
      setFormError('Indiquez au moins un titre ou quelques mots pour Gemini.');
      return;
    }
    setFormError('');
    setAiDraftingId('new');
    setAiError(null);
    try {
      const result = await draftReplyWithGemini(
        {
          prompt: `Rédige un texte prédéfini prêt à coller intitulé "${newTitle || 'Réponse rapide'}" (catégorie ${newCategory}).`,
          contextText: newContent,
        },
        geminiSettings
      );
      setNewContent(result.reply);
      onNotify?.(
        result.usedKey === 'fallback'
          ? 'Brouillon Gemini généré (clé de secours)'
          : 'Brouillon Gemini généré'
      );
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Échec de génération Gemini.'
      );
    } finally {
      setAiDraftingId(null);
    }
  };

  const renderSnippetEditor = (snippet: TextSnippet, idPrefix: string) => (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <span className="text-xs text-slate-500">
          Collé via ClipboardManager + ACTION_SET_TEXT
        </span>
        <div className="flex items-center gap-1.5">
          {geminiSettings.enabled && (
            <button
              type="button"
              onClick={() => void handleAiImproveSnippet(snippet)}
              disabled={aiDraftingId === snippet.id}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {aiDraftingId === snippet.id
                  ? 'Rédaction…'
                  : 'Améliorer (Gemini)'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleCopyPreview(snippet)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100"
          >
            {copiedId === snippet.id ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copiedId === snippet.id ? 'Copié' : 'Copier l’aperçu'}</span>
          </button>
        </div>
      </div>

      {aiError && (
        <div
          role="alert"
          className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl"
        >
          {aiError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label
            htmlFor={`${idPrefix}-title`}
            className="text-xs font-medium text-slate-700"
          >
            Titre du modèle
          </label>
          <input
            id={`${idPrefix}-title`}
            type="text"
            value={snippet.title}
            onChange={(e) =>
              onUpdateSnippet({
                ...snippet,
                title: e.target.value,
                updatedAt: new Date().toISOString().slice(0, 10),
              })
            }
            className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor={`${idPrefix}-cat`}
            className="text-xs font-medium text-slate-700"
          >
            Catégorie
          </label>
          <select
            id={`${idPrefix}-cat`}
            value={snippet.category}
            onChange={(e) =>
              onUpdateSnippet({ ...snippet, category: e.target.value })
            }
            className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <label
            htmlFor={`${idPrefix}-content`}
            className="text-xs font-medium text-slate-700"
          >
            Contenu du texte prédéfini
          </label>
          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-1.5">
            {VARIABLE_TOKENS.map((varToken) => (
              <button
                key={varToken}
                type="button"
                onClick={() =>
                  onUpdateSnippet({
                    ...snippet,
                    content: `${snippet.content}${snippet.content ? ' ' : ''}${varToken}`,
                    updatedAt: new Date().toISOString().slice(0, 10),
                  })
                }
                className="min-h-[34px] px-2.5 py-1 text-[11px] font-mono text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
              >
                + {varToken}
              </button>
            ))}
          </div>
        </div>
        <textarea
          id={`${idPrefix}-content`}
          rows={3}
          value={snippet.content}
          onChange={(e) =>
            onUpdateSnippet({
              ...snippet,
              content: e.target.value,
              updatedAt: new Date().toISOString().slice(0, 10),
            })
          }
          className="px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
        />
      </div>

      <div className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
        <span className="font-medium text-slate-500">Aperçu dynamique : </span>
        <span className="text-slate-900 break-words">
          {resolveSnippetText(snippet.content, createInitialDeviceState())}
        </span>
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Search, Category Filters, Quick Create & Snippets List */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden flex flex-col">
        <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 tabular-nums">
              Textes prédéfinis ({snippets.length})
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                showCreateForm
                  ? 'bg-slate-200 text-slate-800'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              {showCreateForm ? (
                <>
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Fermer</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Nouveau</span>
                </>
              )}
            </button>
          </div>

          {showCreateForm && (
            <form
              onSubmit={handleCreate}
              className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col gap-3 animate-df-fade-in"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900">
                  Créer un texte prédéfini
                </div>
                {geminiSettings.enabled && (
                  <button
                    type="button"
                    onClick={() => void handleAiDraftNew()}
                    disabled={aiDraftingId === 'new'}
                    className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>
                      {aiDraftingId === 'new' ? 'Rédaction…' : 'Générer (Gemini)'}
                    </span>
                  </button>
                )}
              </div>
              {formError && (
                <div
                  role="alert"
                  className="p-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
                >
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  aria-label="Titre du nouveau modèle"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Titre (ex. Relance client)"
                  className="min-h-[42px] px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-xl"
                />
                <select
                  aria-label="Catégorie du nouveau modèle"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="min-h-[42px] px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-xl"
                >
                  {CATEGORIES.filter((c) => c !== 'Tous').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                aria-label="Contenu du nouveau modèle"
                rows={3}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Bonjour, suite à notre échange du {{date}}..."
                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {VARIABLE_TOKENS.map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() =>
                      setNewContent((p) => `${p}${p ? ' ' : ''}${tok}`)
                    }
                    className="min-h-[32px] px-2 py-1 text-[11px] font-mono text-blue-700 bg-blue-50 border border-blue-200 rounded-lg whitespace-nowrap shrink-0"
                  >
                    + {tok}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700"
              >
                Enregistrer le modèle
              </button>
            </form>
          )}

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
              className="w-full min-h-[44px] sm:min-h-[38px] pl-9 pr-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-1 p-1 bg-slate-100 rounded-xl sm:rounded-lg">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`min-h-[36px] sm:min-h-[30px] px-3 sm:px-2.5 py-1 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterCategory === cat
                    ? 'bg-white text-slate-900 shadow-xs'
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
          <div className="divide-y divide-slate-100 lg:max-h-[500px] overflow-y-auto">
            {filteredSnippets.map((snippet) => {
              const isSelected = snippet.id === selectedId;
              return (
                <div
                  key={snippet.id}
                  className={isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50'}
                >
                  <div className="px-3.5 sm:px-4 py-3 flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedId(isSelected ? '' : snippet.id)
                      }
                      aria-expanded={isSelected}
                      className="flex-1 min-w-0 text-left py-0.5 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {snippet.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {snippet.category} · {snippet.updatedAt}
                        </div>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {snippet.content}
                        </p>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 lg:hidden shrink-0 mt-1 transition-transform duration-150 ${
                          isSelected ? 'rotate-180 text-blue-600' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSnippet(snippet.id)}
                      aria-label={`Supprimer le texte ${snippet.title}`}
                      className="min-h-[40px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-xl hover:bg-red-50 shrink-0"
                    >
                      <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Mobile Inline Editor */}
                  {isSelected && (
                    <div className="lg:hidden px-3.5 pb-4 pt-2 border-t border-slate-200/70 bg-white animate-df-fade-in">
                      {renderSnippetEditor(snippet, `mob-${snippet.id}`)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop Right Column: Active Snippet Editor */}
      <div className="hidden lg:flex lg:col-span-7 flex-col gap-5">
        {activeSnippet ? (
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Édition du modèle : {activeSnippet.title}
            </h3>
            {renderSnippetEditor(activeSnippet, 'desk')}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Sélectionnez un modèle à gauche pour l’éditer ou cliquez sur « Nouveau ».
          </div>
        )}
      </div>
    </div>
  );
};
