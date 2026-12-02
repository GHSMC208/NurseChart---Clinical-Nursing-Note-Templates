import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Star,
  Copy,
  Check,
  X,
  Layers,
  Stethoscope,
  Syringe,
  Bandage,
  Wind,
  Activity,
  AlertTriangle,
  Sparkles,
  UserCheck,
  RotateCcw,
  Droplets,
  Pipette,
  HeartPulse,
  ClipboardCheck,
  ShieldCheck,
  Tag,
  Zap,
  Edit3,
  Flame,
  GripHorizontal,
  Pin,
} from 'lucide-react';
import {
  NoteTemplate,
  CATEGORIES,
  PROCEDURE_CATEGORIES,
  isTemplateProcedure,
  getTemplateProcedureCategory,
} from '../data/templates';
import { NoteFormatType, compileNoteText } from '../utils/formatter';
import { ColorTheme, THEMES } from '../utils/theme';

interface TemplateSelectorProps {
  templates: NoteTemplate[];
  allTemplates?: NoteTemplate[];
  selectedTemplateId: string;
  onSelectTemplate: (template: NoteTemplate) => void;
  favorites: string[];
  onToggleFavorite: (id: string, e: React.MouseEvent) => void;
  activeCategory: string;
  onChangeCategory: (category: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  preferredFormat: NoteFormatType;
  colorTheme?: ColorTheme;
  viewMode?: 'all' | 'procedures';
  onToggleViewMode?: (mode: 'all' | 'procedures') => void;
  activeProcedureCategory?: string;
  onChangeProcedureCategory?: (catId: string) => void;
  onEditTemplate?: (template: NoteTemplate) => void;
  onRestoreTemplate?: (templateId: string) => void;
  onRestoreAllDefaults?: () => void;
  modifiedCount?: number;
  isAdmin?: boolean;
}

// Icon mapper for general categories
const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  all: <Layers className="w-[18px] h-[18px] shrink-0" />,
  routine: <Stethoscope className="w-[18px] h-[18px] shrink-0 text-blue-500" />,
  vascular: <Syringe className="w-[18px] h-[18px] shrink-0 text-violet-500" />,
  wound: <Bandage className="w-[18px] h-[18px] shrink-0 text-amber-500" />,
  respiratory: <Wind className="w-[18px] h-[18px] shrink-0 text-sky-500" />,
  gigu: <Activity className="w-[18px] h-[18px] shrink-0 text-emerald-500" />,
  emergency: <AlertTriangle className="w-[18px] h-[18px] shrink-0 text-rose-500" />,
  ccu: <HeartPulse className="w-[18px] h-[18px] shrink-0 text-rose-600" />,
  custom: <Sparkles className="w-[18px] h-[18px] shrink-0 text-indigo-500" />,
};

// Icon mapper for procedure categories
const PROCEDURE_ICONS: Record<string, React.ReactNode> = {
  all: <Layers className="w-[18px] h-[18px] shrink-0" />,
  all_procedures: <Layers className="w-[18px] h-[18px] shrink-0" />,
  vascular: <Syringe className="w-[18px] h-[18px] shrink-0 text-violet-500" />,
  respiratory: <Wind className="w-[18px] h-[18px] shrink-0 text-sky-500" />,
  gigu: <Activity className="w-[18px] h-[18px] shrink-0 text-emerald-500" />,
  wound: <Bandage className="w-[18px] h-[18px] shrink-0 text-amber-500" />,
  periop: <ClipboardCheck className="w-[18px] h-[18px] shrink-0 text-teal-500" />,
  emergency: <HeartPulse className="w-[18px] h-[18px] shrink-0 text-rose-500" />,
  bedside: <ShieldCheck className="w-[18px] h-[18px] shrink-0 text-blue-500" />,
  cardiac: <HeartPulse className="w-[18px] h-[18px] shrink-0 text-rose-600" />,
};

export const TemplateSelector: React.FC<TemplateSelectorProps> = ({
  templates,
  allTemplates = [],
  selectedTemplateId,
  onSelectTemplate,
  favorites,
  onToggleFavorite,
  activeCategory,
  onChangeCategory,
  searchQuery,
  onSearchChange,
  preferredFormat,
  colorTheme = 'blue',
  viewMode = 'all',
  onToggleViewMode,
  activeProcedureCategory = 'all_procedures',
  onChangeProcedureCategory,
  onEditTemplate,
  onRestoreTemplate,
  onRestoreAllDefaults,
  modifiedCount = 0,
  isAdmin = false,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Floating window state for category / topic / search problem lists
  const [floatingWindow, setFloatingWindow] = useState<{
    type: 'category' | 'procedure_category' | 'topic' | 'search';
    id: string;
    title: string;
    subtitle?: string;
    icon: React.ReactNode;
    query?: string;
  } | null>(null);
  const [floatingSearch, setFloatingSearch] = useState('');
  const [isFloatingPinned, setIsFloatingPinned] = useState(false);
  const [windowPos, setWindowPos] = useState<{ x: number; y: number } | null>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const theme = THEMES[colorTheme] || THEMES.blue;

  // Compute safe default floating position right beside the sidebar on desktop, centered on small screens
  const getDefaultFloatingPos = () => {
    if (typeof window === 'undefined') return { x: 380, y: 92 };
    const winW = window.innerWidth;
    const panelW = Math.min(540, winW - 24);
    if (winW >= 768) {
      const sidebarRight = winW >= 1280 ? 382 : winW >= 1024 ? 362 : 332;
      const x = Math.min(sidebarRight, Math.max(12, winW - panelW - 16));
      return { x, y: 88 };
    }
    return { x: Math.max(12, Math.round((winW - panelW) / 2)), y: 72 };
  };

  const openFloatingList = (config: {
    type: 'category' | 'procedure_category' | 'topic' | 'search';
    id: string;
    title: string;
    subtitle?: string;
    icon: React.ReactNode;
    query?: string;
  }) => {
    setFloatingWindow(config);
    setFloatingSearch('');
    setWindowPos((prev) => prev ?? getDefaultFloatingPos());
  };

  // Close floating window on Escape key
  useEffect(() => {
    if (!floatingWindow) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFloatingWindow(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [floatingWindow]);

  // Drag listeners for floating window title bar
  useEffect(() => {
    if (!isDragging) return;
    const handlePointerMove = (e: MouseEvent) => {
      if (!dragOffsetRef.current) return;
      const winW = window.innerWidth;
      const winH = window.innerHeight;
      const panelW = Math.min(540, winW - 24);
      const nextX = Math.max(8, Math.min(winW - panelW - 8, e.clientX - dragOffsetRef.current.dx));
      const nextY = Math.max(8, Math.min(winH - 120, e.clientY - dragOffsetRef.current.dy));
      setWindowPos({ x: nextX, y: nextY });
    };
    const handlePointerUp = () => {
      setIsDragging(false);
      dragOffsetRef.current = null;
    };
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
    };
  }, [isDragging]);

  // Compute matching problem/note templates for the active floating window
  const floatingTemplates = useMemo(() => {
    if (!floatingWindow) return [];
    const source = allTemplates.length > 0 ? allTemplates : templates;

    let matched = source;
    if (floatingWindow.type === 'category') {
      if (floatingWindow.id === 'custom') {
        matched = source.filter((t) => t.isCustom);
      } else if (floatingWindow.id !== 'all') {
        matched = source.filter((t) => t.category === floatingWindow.id);
      }
    } else if (floatingWindow.type === 'procedure_category') {
      matched = source.filter((t) => {
        if (!isTemplateProcedure(t)) return false;
        if (floatingWindow.id === 'all_procedures') return true;
        return getTemplateProcedureCategory(t) === floatingWindow.id;
      });
    } else if ((floatingWindow.type === 'topic' || floatingWindow.type === 'search') && floatingWindow.query) {
      const baseSource =
        floatingWindow.type === 'search' && viewMode === 'procedures'
          ? source.filter((t) => isTemplateProcedure(t))
          : source;
      const terms = floatingWindow.query.toLowerCase().trim().split(/\s+/);
      matched = baseSource.filter((tpl) => {
        const haystack = [
          tpl.title,
          tpl.description,
          tpl.categoryLabel,
          tpl.procedureCategoryLabel || '',
          ...(tpl.tags || []),
          ...(tpl.procedureBadges || []),
        ]
          .join(' ')
          .toLowerCase();
        return terms.every((term) => haystack.includes(term));
      });
    }

    if (floatingSearch.trim()) {
      const qTerms = floatingSearch.toLowerCase().trim().split(/\s+/);
      matched = matched.filter((tpl) => {
        const haystack = [
          tpl.title,
          tpl.description,
          tpl.categoryLabel,
          tpl.procedureCategoryLabel || '',
          ...(tpl.tags || []),
          ...(tpl.procedureBadges || []),
        ]
          .join(' ')
          .toLowerCase();
        return qTerms.every((term) => haystack.includes(term));
      });
    }

    return matched;
  }, [floatingWindow, floatingSearch, allTemplates, templates, viewMode]);

  const handleQuickCopy = (template: NoteTemplate, e: React.MouseEvent) => {
    e.stopPropagation();
    const defaultVals: Record<string, string> = {};
    template.fields.forEach((f) => {
      defaultVals[f.id] = f.defaultValue;
    });
    const text = compileNoteText(template, defaultVals, preferredFormat);
    navigator.clipboard.writeText(text);
    setCopiedId(template.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  // Compute total procedures count
  const totalProceduresCount = useMemo(() => {
    const list = allTemplates.length > 0 ? allTemplates : templates;
    return list.filter((t) => isTemplateProcedure(t)).length;
  }, [allTemplates, templates]);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-colors">
      {/* Top View Mode Switcher: "All Notes" vs "Categorized Procedures" */}
      <div className="p-2 sm:p-2.5 bg-slate-100/70 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
        <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/80 dark:bg-slate-800 rounded-lg text-xs font-semibold">
          <button
            type="button"
            onClick={() => onToggleViewMode && onToggleViewMode('all')}
            className={`py-1.5 px-2 rounded-md transition-all flex items-center justify-center gap-1.5 ${
              viewMode === 'all'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4 text-blue-500 shrink-0" />
            <span>All Notes</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleViewMode && onToggleViewMode('procedures')}
            className={`py-1.5 px-2 rounded-md transition-all flex items-center justify-center gap-1.5 ${
              viewMode === 'procedures'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Stethoscope className="w-4 h-4 text-teal-500 shrink-0" />
            <span className="truncate">Procedure Notes</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                viewMode === 'procedures'
                  ? 'bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300'
                  : 'bg-slate-300/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {totalProceduresCount}
            </span>
          </button>
        </div>
      </div>

      {/* Search Bar & Mode-Specific Category Chips */}
      <div className="p-3 space-y-2.5 flex-1 overflow-y-auto">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder={
              viewMode === 'procedures'
                ? 'Search procedures (e.g. NG tube, PIV, chest tube, foley, time-out)...'
                : 'Search templates (e.g. foley, vent, skin, ews)...'
            }
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              onSearchChange(val);
              if (val.trim()) {
                openFloatingList({
                  type: 'search',
                  id: 'search',
                  title: `Search: "${val.trim()}"`,
                  subtitle: viewMode === 'procedures' ? 'Matching procedure notes' : 'Matching clinical problems & templates',
                  query: val.trim(),
                  icon: <Search className="w-4 h-4 text-blue-500" />,
                });
              } else if (floatingWindow?.type === 'search') {
                setFloatingWindow(null);
              }
            }}
            className={`w-full pl-9 pr-8 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none ${theme.focusBorder} focus:bg-white dark:focus:bg-slate-800 transition-colors`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                if (floatingWindow?.type === 'search') {
                  setFloatingWindow(null);
                }
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Categories Section */}
        {viewMode === 'procedures' ? (
          /* PROCEDURE CATEGORIES SELECTOR */
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-bold text-[10px] uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1">
                <Stethoscope className="w-3.5 h-3.5 text-teal-500" />
                Procedure Categories:
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {PROCEDURE_CATEGORIES.map((cat) => {
                const isActive = activeProcedureCategory === cat.id;
                const catIcon = PROCEDURE_ICONS[cat.iconType] || <Layers className="w-[18px] h-[18px]" />;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      if (onChangeProcedureCategory) onChangeProcedureCategory(cat.id);
                      openFloatingList({
                        type: 'procedure_category',
                        id: cat.id,
                        title: cat.label,
                        subtitle: cat.description,
                        icon: catIcon,
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                      isActive
                        ? 'bg-teal-700 dark:bg-teal-600 text-white shadow-2xs font-semibold'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{catIcon}</span>
                    <span>{cat.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* STANDARD GENERAL CATEGORIES */
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {CATEGORIES.map((cat) => {
                const isActive = activeCategory === cat.id;
                const catIcon = CATEGORY_ICONS[cat.id] || <Layers className="w-[18px] h-[18px]" />;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onChangeCategory(cat.id);
                      if (searchQuery) onSearchChange('');
                      openFloatingList({
                        type: 'category',
                        id: cat.id,
                        title: cat.label,
                        icon: catIcon,
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                      isActive
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-2xs font-semibold'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className={isActive ? 'text-white dark:text-slate-900' : ''}>
                      {catIcon}
                    </span>
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick Topic Shortcuts */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider text-[10px] mr-0.5">
                Topics:
              </span>
              {[
                { label: 'Critical Care (ICU / CCU)', query: 'icu ccu', icon: <HeartPulse className="w-4 h-4 shrink-0 text-rose-600" /> },
                { label: 'Ventilated ICU/CCU', query: 'ventilated', icon: <Wind className="w-4 h-4 shrink-0 text-sky-500" /> },
                { label: 'CRRT / Dialysis', query: 'crrt', icon: <Droplets className="w-4 h-4 shrink-0 text-blue-500" /> },
                { label: 'ICP & Neuro ICU', query: 'icp', icon: <Activity className="w-4 h-4 shrink-0 text-purple-500" /> },
                { label: 'Sepsis Resuscitation', query: 'sepsis', icon: <Flame className="w-4 h-4 shrink-0 text-rose-500" /> },
                { label: 'Repositioning', query: 'repositioning', icon: <RotateCcw className="w-4 h-4 shrink-0 text-teal-600" /> },
                { label: 'Shift Receiving', query: 'receiving', icon: <UserCheck className="w-4 h-4 shrink-0 text-blue-600" /> },
                { label: 'Pain & Analgesia', query: 'pain', icon: <HeartPulse className="w-4 h-4 shrink-0 text-amber-500" /> },
                { label: 'Fever Spike', query: 'fever', icon: <Flame className="w-4 h-4 shrink-0 text-rose-500" /> },
                { label: 'Chest Pain (PQRST)', query: 'chest pain', icon: <HeartPulse className="w-4 h-4 shrink-0 text-rose-600" /> },
                { label: 'Acute Dyspnea', query: 'dyspnea', icon: <Wind className="w-4 h-4 shrink-0 text-sky-500" /> },
                { label: 'Cardioversion', query: 'cardioversion', icon: <Zap className="w-4 h-4 shrink-0 text-amber-500" /> },
                { label: 'TEE Assist', query: 'tee', icon: <Stethoscope className="w-4 h-4 shrink-0 text-purple-500" /> },
                { label: 'Post-Cath / TR Band', query: 'angiogram', icon: <Activity className="w-4 h-4 shrink-0 text-rose-500" /> },
                { label: 'Mega Code (ACLS)', query: 'mega code', icon: <HeartPulse className="w-4 h-4 shrink-0 text-rose-500" /> },
                { label: 'Bedside Time-Out', query: 'time-out', icon: <ShieldCheck className="w-4 h-4 shrink-0 text-blue-500" /> },
                { label: 'NG / OG Tube', query: 'ng tube', icon: <Activity className="w-4 h-4 shrink-0 text-emerald-500" /> },
                { label: 'Blood Cultures', query: 'blood culture', icon: <Syringe className="w-4 h-4 shrink-0 text-purple-500" /> },
                { label: 'Chest Tube', query: 'chest tube', icon: <Wind className="w-4 h-4 shrink-0 text-sky-500" /> },
                { label: 'Port-a-Cath', query: 'port-a-cath', icon: <Droplets className="w-4 h-4 shrink-0 text-indigo-500" /> },
                { label: 'Wound & VAC', query: 'vac', icon: <Bandage className="w-4 h-4 shrink-0 text-amber-500" /> },
                { label: 'Pre-Op Checklist', query: 'pre-op', icon: <ClipboardCheck className="w-4 h-4 shrink-0 text-teal-500" /> },
                { label: 'PACU Aldrete', query: 'pacu', icon: <Activity className="w-4 h-4 shrink-0 text-cyan-500" /> },
                { label: 'Foley', query: 'foley', icon: <Pipette className="w-4 h-4 shrink-0 text-emerald-500" /> },
              ].map((topic) => {
                const isCurrent = searchQuery.toLowerCase() === topic.query.toLowerCase();
                return (
                  <button
                    key={topic.label}
                    type="button"
                    onClick={() => {
                      onSearchChange(topic.query);
                      onChangeCategory('all');
                      openFloatingList({
                        type: 'topic',
                        id: topic.label,
                        title: topic.label,
                        query: topic.query,
                        icon: topic.icon,
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors ${
                      isCurrent
                        ? theme.activeItem
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{topic.icon}</span>
                    <span>{topic.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Optional Restore All Footer (only visible when templates have been customized) */}
      {modifiedCount > 0 && onRestoreAllDefaults && (
        <div className="px-3 py-2 bg-slate-50/80 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onRestoreAllDefaults}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:text-amber-950 dark:hover:text-amber-100 bg-amber-100/90 dark:bg-amber-950/70 hover:bg-amber-200 px-2.5 py-1 rounded border border-amber-300/80 dark:border-amber-800/80 transition-colors shrink-0 shadow-2xs"
            title="Restore all customized templates back to factory default"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{modifiedCount} edited · Restore All</span>
          </button>
        </div>
      )}
      {/* Floating Problem / Template List Window */}
      {floatingWindow &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              left: `${(windowPos ?? getDefaultFloatingPos()).x}px`,
              top: `${(windowPos ?? getDefaultFloatingPos()).y}px`,
              width: 'min(540px, calc(100vw - 24px))',
              maxHeight: 'min(76vh, calc(100vh - 96px))',
            }}
            className="fixed z-40 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden ring-1 ring-slate-900/10 dark:ring-white/10"
          >
            {/* Draggable Window Title Bar */}
            <div
              onMouseDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                const pos = windowPos ?? getDefaultFloatingPos();
                dragOffsetRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
                setIsDragging(true);
              }}
              className={`px-4 py-3 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 select-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <GripHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 shadow-2xs">
                  {floatingWindow.icon}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {floatingWindow.title}
                    </h3>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${theme.primaryBadge}`}>
                      {floatingTemplates.length} {floatingTemplates.length === 1 ? 'problem' : 'problems'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {floatingWindow.subtitle || 'Select a clinical problem or note template to load into Note Studio'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsFloatingPinned((prev) => !prev)}
                  title={isFloatingPinned ? 'Unpin: auto-close when selecting a note' : 'Pin window: keep open while browsing multiple notes'}
                  className={`p-1.5 rounded-lg transition-colors ${
                    isFloatingPinned
                      ? theme.activeItem
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                  }`}
                >
                  <Pin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setFloatingWindow(null)}
                  title="Close floating window (Esc)"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quick Filter inside Floating Window */}
            <div className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={floatingSearch}
                  onChange={(e) => setFloatingSearch(e.target.value)}
                  placeholder={`Filter within ${floatingWindow.title}...`}
                  className={`w-full pl-9 pr-8 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none ${theme.focusBorder}`}
                />
                {floatingSearch && (
                  <button
                    type="button"
                    onClick={() => setFloatingSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Problem / Template List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 bg-slate-50/60 dark:bg-slate-950/40">
              {floatingTemplates.length === 0 ? (
                <div className="text-center py-10 px-4">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    No matching clinical problems found
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {floatingSearch
                      ? 'Try clearing the filter above or choose another category.'
                      : 'Create a custom template using "+ New Template" in the header.'}
                  </p>
                </div>
              ) : (
                floatingTemplates.map((tpl) => renderTemplateCard(tpl, true))
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              <span>Drag header to move · Click any item to load into Note Studio</span>
              <button
                type="button"
                onClick={() => setFloatingWindow(null)}
                className="px-2.5 py-1 rounded-md font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Close
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );

  // Template Card Render Helper
  function renderTemplateCard(tpl: NoteTemplate, fromFloating = false) {
    const isSelected = tpl.id === selectedTemplateId;
    const isFav = favorites.includes(tpl.id);
    const isCopied = copiedId === tpl.id;
    const isProc = isTemplateProcedure(tpl);
    const procCategory = getTemplateProcedureCategory(tpl);

    return (
      <div
        key={`${fromFloating ? 'float-' : ''}${tpl.id}`}
        onClick={() => {
          onSelectTemplate(tpl);
          if (fromFloating && !isFloatingPinned) {
            setFloatingWindow(null);
          }
        }}
        className={`group relative p-2.5 rounded-lg cursor-pointer transition-all border ${
          isSelected
            ? theme.activeCard
            : 'bg-white dark:bg-slate-900 border-slate-200/70 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0 flex items-start gap-2.5">
            <div className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5 border border-slate-200/60 dark:border-slate-700/60">
              {isProc ? (
                PROCEDURE_ICONS[procCategory] || <Stethoscope className="w-3.5 h-3.5 text-teal-500" />
              ) : (
                CATEGORY_ICONS[tpl.category] || <Layers className="w-3.5 h-3.5 text-slate-400" />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3
                  className={`text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:${theme.textAccent} transition-colors truncate`}
                >
                  {tpl.title}
                </h3>
              </div>

              {/* Metadata line with procedure badges */}
              <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                {isProc && (
                  <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded bg-teal-50 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800/50">
                    <Stethoscope className="w-2.5 h-2.5" />
                    Procedure
                  </span>
                )}
                <span>{tpl.categoryLabel}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="font-mono tabular-nums">{tpl.fields.length} fields</span>
                {tpl.isCustom ? (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span className={`${theme.textAccent} font-medium`}>Custom</span>
                  </>
                ) : tpl.isModified ? (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/50">
                      Customized
                    </span>
                  </>
                ) : null}
              </div>

              {/* Procedure Badges if available */}
              {tpl.procedureBadges && tpl.procedureBadges.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                  {tpl.procedureBadges.slice(0, 3).map((badge, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-0.5 text-[9px] font-medium px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/60 dark:border-slate-700/60"
                    >
                      <Tag className="w-2 h-2 text-slate-400" />
                      {badge}
                    </span>
                  ))}
                </div>
              )}

              <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                {tpl.description}
              </p>
            </div>
          </div>

          {/* Actions: Edit, Restore, Favorite Star & Quick Copy */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {onEditTemplate && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (fromFloating) setFloatingWindow(null);
                  onEditTemplate(tpl);
                }}
                title={
                  isAdmin
                    ? 'Edit this note template, custom variables, or phrasing'
                    : 'Edit this note template (Admin sign-in required)'
                }
                className="p-1.5 rounded-md text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}

            {tpl.isModified && onRestoreTemplate && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRestoreTemplate(tpl.id);
                }}
                title={
                  isAdmin
                    ? 'Restore this template back to factory hospital default'
                    : 'Restore this template (Admin sign-in required)'
                }
                className="p-1.5 rounded-md text-amber-600 dark:text-amber-400 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/60 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => onToggleFavorite(tpl.id, e)}
              title={isFav ? 'Remove from favorites' : 'Add to favorites'}
              className={`p-1.5 rounded-md transition-colors ${
                isFav
                  ? 'text-amber-500 hover:text-amber-600'
                  : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-300'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
            </button>

            <button
              type="button"
              onClick={(e) => handleQuickCopy(tpl, e)}
              title="Quick Copy with default values"
              className={`p-1.5 rounded-md transition-colors ${
                isCopied
                  ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                  : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isCopied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }
};
