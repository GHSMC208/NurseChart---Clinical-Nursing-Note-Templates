import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Header } from './components/Header';
import { TemplateSelector } from './components/TemplateSelector';
import { NoteStudio } from './components/NoteStudio';
import { TemplateEditorModal } from './components/TemplateEditorModal';
import { ClinicalGuideModal } from './components/ClinicalGuideModal';
import { PatientWorklistBar, PatientSlot } from './components/PatientWorklistBar';
import { ClinicalCalculatorsModal } from './components/ClinicalCalculatorsModal';
import { ShiftTimersWidget } from './components/ShiftTimersWidget';
import { AdminLoginModal, AdminUserSession } from './components/AdminLoginModal';
import { AdminConsoleModal } from './components/AdminConsoleModal';
import { LoginGate } from './components/LoginGate';
import {
  INITIAL_TEMPLATES,
  NoteTemplate,
  isTemplateProcedure,
  getTemplateProcedureCategory,
  isDefaultTemplateId,
  getInitialTemplateById,
} from './data/templates';
import { compileNoteText, NoteFormatType } from './utils/formatter';
import { ColorTheme, THEMES } from './utils/theme';
import { FileText, CheckCircle2 } from 'lucide-react';

const STORAGE_KEY_CUSTOM = 'nursechart_custom_templates';
const STORAGE_KEY_MODIFIED = 'nursechart_modified_default_templates';
const STORAGE_KEY_FAVS = 'nursechart_favorites';
const STORAGE_KEY_FORMAT = 'nursechart_preferred_format';
const STORAGE_KEY_NIGHT = 'nursechart_night_mode';
const STORAGE_KEY_THEME = 'nursechart_color_theme';
const STORAGE_KEY_SLOTS = 'nursechart_patient_slots';
const STORAGE_KEY_ACTIVE_SLOT = 'nursechart_active_slot_id';

const VALID_FORMATS: NoteFormatType[] = ['dar', 'soap', 'concise', 'narrative'];

function isValidTemplate(item: unknown): item is NoteTemplate {
  if (!item || typeof item !== 'object') return false;
  const t = item as Partial<NoteTemplate>;
  return (
    typeof t.id === 'string' &&
    typeof t.title === 'string' &&
    Array.isArray(t.fields) &&
    Array.isArray(t.tags) &&
    Boolean(t.formats && typeof t.formats === 'object')
  );
}

function isValidSlot(item: unknown): item is PatientSlot {
  if (!item || typeof item !== 'object') return false;
  const s = item as Partial<PatientSlot>;
  return typeof s.id === 'string' && typeof s.bedLabel === 'string';
}

const INITIAL_SLOTS: PatientSlot[] = [
  { id: 'slot_1', bedLabel: 'Bed 301', templateId: 'routine-head-to-toe', fieldValues: {}, manualText: '', format: 'concise', lastUpdated: Date.now() },
  { id: 'slot_2', bedLabel: 'Bed 302', templateId: 'routine-pain-assessment-reassessment', fieldValues: {}, manualText: '', format: 'concise', lastUpdated: Date.now() },
  { id: 'slot_3', bedLabel: 'Bed 303', templateId: 'emergency-fever-febrile-episode', fieldValues: {}, manualText: '', format: 'concise', lastUpdated: Date.now() },
  { id: 'slot_4', bedLabel: 'Bed 304', templateId: 'routine-positioning-turn', fieldValues: {}, manualText: '', format: 'concise', lastUpdated: Date.now() },
];

export default function App() {
  // Load custom templates safely
  const [customTemplates, setCustomTemplates] = useState<NoteTemplate[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CUSTOM);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.filter(isValidTemplate) : [];
    } catch {
      return [];
    }
  });

  // Load modified versions of default templates safely
  const [modifiedTemplates, setModifiedTemplates] = useState<Record<string, NoteTemplate>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_MODIFIED);
      const parsed = saved ? JSON.parse(saved) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const clean: Record<string, NoteTemplate> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (isValidTemplate(v)) clean[k] = v;
      }
      return clean;
    } catch {
      return {};
    }
  });

  // Combine initial (with user customizations) + custom templates
  const allTemplates = useMemo(() => {
    const defaultsWithModifications = INITIAL_TEMPLATES.map((tpl) => {
      if (modifiedTemplates[tpl.id]) {
        return { ...modifiedTemplates[tpl.id], isModified: true };
      }
      return tpl;
    });
    return [...customTemplates, ...defaultsWithModifications];
  }, [customTemplates, modifiedTemplates]);

  // Selected template
  const [selectedTemplate, setSelectedTemplate] = useState<NoteTemplate>(() => {
    const initial = INITIAL_TEMPLATES[0];
    try {
      const saved = localStorage.getItem(STORAGE_KEY_MODIFIED);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && isValidTemplate(parsed[initial.id])) {
          return { ...parsed[initial.id], isModified: true };
        }
      }
    } catch {}
    return initial;
  });

  // Favorites
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_FAVS);
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string')
        : ['routine-head-to-toe', 'routine-ed-admission-receiving', 'routine-positioning-turn'];
    } catch {
      return ['routine-head-to-toe', 'routine-ed-admission-receiving'];
    }
  });

  // Active category & search
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeNavView, setActiveNavView] = useState<'templates' | 'procedures' | 'favorites' | 'custom'>('templates');
  const [viewMode, setViewMode] = useState<'all' | 'procedures'>('all');
  const [activeProcedureCategory, setActiveProcedureCategory] = useState<string>('all_procedures');

  // Format type
  const [activeFormat, setActiveFormat] = useState<NoteFormatType>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_FORMAT) as NoteFormatType | null;
      return saved && VALID_FORMATS.includes(saved) ? saved : 'concise';
    } catch {
      return 'concise';
    }
  });

  // Field values for active template
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});

  // Direct manual note text - empty by default
  const [manualText, setManualText] = useState<string>(() => {
    try {
      const savedSlots = localStorage.getItem(STORAGE_KEY_SLOTS);
      const activeId = localStorage.getItem(STORAGE_KEY_ACTIVE_SLOT);
      if (savedSlots && activeId) {
        const parsed = JSON.parse(savedSlots);
        if (Array.isArray(parsed)) {
          const active = parsed.find((s) => isValidSlot(s) && s.id === activeId);
          if (active && typeof active.manualText === 'string') {
            return active.manualText;
          }
        }
      }
    } catch {}
    return '';
  });

  // Modals
  const [isEditorModalOpen, setIsEditorModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<NoteTemplate | null>(null);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
  const [isCalculatorsOpen, setIsCalculatorsOpen] = useState(false);
  const [isTimersOpen, setIsTimersOpen] = useState(false);
  const [activeTimerCount, setActiveTimerCount] = useState(0);

  // Admin Authentication State (Bearer token held strictly in memory)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const adminTokenRef = useRef<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUserSession | null>(null);
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [adminLoginContext, setAdminLoginContext] = useState<string | null>(null);
  const [isAdminConsoleOpen, setIsAdminConsoleOpen] = useState(false);
  const pendingAdminActionRef = useRef<(() => void) | null>(null);
  const isAdmin = Boolean(adminToken && adminUser);

  // Shift Patient Worklist Slots (Privacy-Safe Room/Bed switcher)
  const [patientSlots, setPatientSlots] = useState<PatientSlot[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SLOTS);
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(isValidSlot).map((s) => ({
          ...s,
          templateId: typeof s.templateId === 'string' ? s.templateId : INITIAL_TEMPLATES[0].id,
          fieldValues: s.fieldValues && typeof s.fieldValues === 'object' ? s.fieldValues : {},
          manualText: typeof s.manualText === 'string' ? s.manualText : '',
          format: VALID_FORMATS.includes(s.format) ? s.format : 'concise',
          lastUpdated: typeof s.lastUpdated === 'number' ? s.lastUpdated : Date.now(),
        }));
        if (valid.length > 0) return valid;
      }
      return INITIAL_SLOTS;
    } catch {
      return INITIAL_SLOTS;
    }
  });

  const [activeSlotId, setActiveSlotId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ACTIVE_SLOT);
      return saved || 'slot_1';
    } catch {
      return 'slot_1';
    }
  });

  const isSwitchingSlotRef = useRef(false);

  // Mobile tab ('library' | 'studio')
  const [mobileTab, setMobileTab] = useState<'library' | 'studio'>('library');

  // Sidebar collapse toggle for maximizing note area
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Fullscreen Zen mode (maximizes note area to 100% of viewport)
  const [isZenMode, setIsZenMode] = useState(false);

  // Night Shift Mode (Dark Mode)
  const [isNightMode, setIsNightMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_NIGHT);
      if (saved !== null) return saved === 'true';
      return false;
    } catch {
      return false;
    }
  });

  // Clinical Color Theme: default 'blue' as requested
  const [colorTheme, setColorTheme] = useState<ColorTheme>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_THEME) as ColorTheme | null;
      return saved && saved in THEMES ? saved : 'blue';
    } catch {
      return 'blue';
    }
  });

  // Global toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Sync dark class on root document
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_NIGHT, String(isNightMode));
      if (isNightMode) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch {
      // storage error ignored
    }
  }, [isNightMode]);

  // Sync color theme
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_THEME, colorTheme);
    } catch {
      // storage error ignored
    }
  }, [colorTheme]);

  // Clear fields when template changes
  useEffect(() => {
    if (isSwitchingSlotRef.current) {
      isSwitchingSlotRef.current = false;
      return;
    }
    setFieldValues({});
  }, [selectedTemplate.id]);

  // Save patient slots to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SLOTS, JSON.stringify(patientSlots));
      localStorage.setItem(STORAGE_KEY_ACTIVE_SLOT, activeSlotId);
    } catch {
      // storage error ignored
    }
  }, [patientSlots, activeSlotId]);

  // Ensure activeSlotId always points to an existing slot
  useEffect(() => {
    if (patientSlots.length > 0 && !patientSlots.some((s) => s.id === activeSlotId)) {
      setActiveSlotId(patientSlots[0].id);
    }
  }, [patientSlots, activeSlotId]);

  // Save favorites to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FAVS, JSON.stringify(favorites));
    } catch {
      // storage error ignored
    }
  }, [favorites]);

  // Save custom templates to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CUSTOM, JSON.stringify(customTemplates));
    } catch {
      // storage error ignored
    }
  }, [customTemplates]);

  // Save modified versions of default templates to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_MODIFIED, JSON.stringify(modifiedTemplates));
    } catch {
      // storage error ignored
    }
  }, [modifiedTemplates]);

  // Save preferred format
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FORMAT, activeFormat);
    } catch {
      // storage error ignored
    }
  }, [activeFormat]);

  // Compute final note text (empty by default)
  const noteOutput = useMemo(() => {
    return manualText ?? '';
  }, [manualText]);

  // Filter templates
  const filteredTemplates = useMemo(() => {
    return allTemplates.filter((tpl) => {
      if (activeNavView === 'favorites' && !favorites.includes(tpl.id)) {
        return false;
      }
      if (activeNavView === 'custom' && !tpl.isCustom) {
        return false;
      }

      // If viewing procedures mode or nav view is 'procedures', strictly filter procedures
      if (viewMode === 'procedures' || activeNavView === 'procedures') {
        if (!isTemplateProcedure(tpl)) return false;

        if (activeProcedureCategory !== 'all_procedures') {
          if (getTemplateProcedureCategory(tpl) !== activeProcedureCategory) {
            return false;
          }
        }
      } else {
        // Standard general category filtering
        if (activeCategory !== 'all') {
          if (activeCategory === 'custom') {
            if (!tpl.isCustom) return false;
          } else if (tpl.category !== activeCategory) {
            return false;
          }
        }
      }

      if (searchQuery.trim()) {
        const terms = searchQuery.toLowerCase().trim().split(/\s+/);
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
      }

      return true;
    });
  }, [allTemplates, activeNavView, favorites, activeCategory, searchQuery, viewMode, activeProcedureCategory]);

  const handleToggleFavorite = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]
    );
  };

  // Sync workspace modifications to active patient slot
  const syncCurrentSlot = (changes: Partial<PatientSlot>) => {
    setPatientSlots((prev) =>
      prev.map((s) => (s.id === activeSlotId ? { ...s, ...changes, lastUpdated: Date.now() } : s))
    );
  };

  // Switch active patient slot with state snapshotting
  const handleSelectSlot = (slotId: string) => {
    if (slotId === activeSlotId) return;

    // 1. Snapshot current active note into current slot
    const updatedSlots = patientSlots.map((s) => {
      if (s.id === activeSlotId) {
        return {
          ...s,
          templateId: selectedTemplate.id,
          fieldValues,
          manualText,
          format: activeFormat,
          lastUpdated: Date.now(),
        };
      }
      return s;
    });

    // 2. Load target slot
    const target = updatedSlots.find((s) => s.id === slotId);
    if (target) {
      isSwitchingSlotRef.current = true;
      const targetTemplate = allTemplates.find((t) => t.id === target.templateId) || INITIAL_TEMPLATES[0];
      setSelectedTemplate(targetTemplate);
      setFieldValues(target.fieldValues || {});
      setManualText(target.manualText ?? '');
      setActiveFormat(target.format || 'concise');
      setToastMessage(`Switched to ${target.bedLabel}`);
      setTimeout(() => setToastMessage(null), 1800);
    }

    setPatientSlots(updatedSlots);
    setActiveSlotId(slotId);
  };

  const handleAddSlot = () => {
    if (patientSlots.length >= 8) {
      setToastMessage('Maximum 8 bed slots reached');
      setTimeout(() => setToastMessage(null), 2000);
      return;
    }

    // Determine smart next bed label (e.g. Bed 301, Bed 302, etc.)
    const existingLabels = new Set(patientSlots.map((s) => s.bedLabel));
    let nextNum = patientSlots.length + 1;
    let candidateLabel = `Bed 30${nextNum}`;
    while (existingLabels.has(candidateLabel)) {
      nextNum++;
      candidateLabel = `Bed 30${nextNum}`;
    }

    const newId = `slot_${Date.now()}`;
    const newSlot: PatientSlot = {
      id: newId,
      bedLabel: candidateLabel,
      templateId: selectedTemplate.id,
      fieldValues: {},
      manualText: '', // Empty note field by default
      format: activeFormat,
      lastUpdated: Date.now(),
    };

    // 1. Snapshot current active slot and append the new slot
    const updatedSlots = patientSlots.map((s) => {
      if (s.id === activeSlotId) {
        return {
          ...s,
          templateId: selectedTemplate.id,
          fieldValues,
          manualText,
          format: activeFormat,
          lastUpdated: Date.now(),
        };
      }
      return s;
    });
    updatedSlots.push(newSlot);

    // 2. Atomically activate new slot and initialize workspace with empty note field
    isSwitchingSlotRef.current = true;
    setPatientSlots(updatedSlots);
    setActiveSlotId(newId);
    setFieldValues({});
    setManualText('');
    setToastMessage(`Added and switched to ${candidateLabel} (Empty note)`);
    setTimeout(() => setToastMessage(null), 1800);
  };

  const handleRemoveSlot = (slotId: string) => {
    if (patientSlots.length <= 1) return;
    const remaining = patientSlots.filter((s) => s.id !== slotId);
    if (remaining.length === 0) return;

    if (activeSlotId === slotId) {
      const nextSlot = remaining[0];
      isSwitchingSlotRef.current = true;
      const targetTemplate = allTemplates.find((t) => t.id === nextSlot.templateId) || INITIAL_TEMPLATES[0];
      setSelectedTemplate(targetTemplate);

      setFieldValues(nextSlot.fieldValues || {});
      setManualText(nextSlot.manualText ?? '');
      setActiveFormat(nextSlot.format || 'concise');
      setActiveSlotId(nextSlot.id);
      setToastMessage(`Removed bed. Switched to ${nextSlot.bedLabel}`);
      setTimeout(() => setToastMessage(null), 1800);
    } else {
      setToastMessage('Bed slot removed');
      setTimeout(() => setToastMessage(null), 1500);
    }

    setPatientSlots(remaining);
  };

  const handleRenameSlot = (slotId: string, newLabel: string) => {
    setPatientSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, bedLabel: newLabel } : s))
    );
    setToastMessage(`Renamed to ${newLabel}`);
    setTimeout(() => setToastMessage(null), 1500);
  };

  const handleSelectTemplate = (template: NoteTemplate) => {
    setSelectedTemplate(template);
    // When nurse selects a template from library, load template into note field with bracketed empty spaces
    const compiled = compileNoteText(template, {}, activeFormat);
    setManualText(compiled);
    setFieldValues({});
    syncCurrentSlot({ templateId: template.id, manualText: compiled, fieldValues: {} });
    setMobileTab('studio');
    setToastMessage(`Loaded: ${template.title}`);
    setTimeout(() => setToastMessage(null), 1800);
  };

  const handleFieldChange = (fieldId: string, value: string) => {
    setFieldValues((prev) => {
      const next = { ...prev, [fieldId]: value };
      const compiled = compileNoteText(selectedTemplate, next, activeFormat);
      setManualText(compiled);
      syncCurrentSlot({ fieldValues: next, manualText: compiled });
      return next;
    });
  };

  const handleResetDefaults = () => {
    setFieldValues({});
    const emptyTemplate = compileNoteText(selectedTemplate, {}, activeFormat);
    setManualText(emptyTemplate);
    syncCurrentSlot({ fieldValues: {}, manualText: emptyTemplate });
    setToastMessage('Note reset with empty bracketed fields');
    setTimeout(() => setToastMessage(null), 2000);
  };

  const handleAppendSnippet = (snippet: string) => {
    const current = noteOutput;
    const updated = current.trim() ? `${current}\n\n${snippet}` : snippet;
    setManualText(updated);
    syncCurrentSlot({ manualText: updated });
  };

  const handleTextChange = (newText: string) => {
    setManualText(newText);
    syncCurrentSlot({ manualText: newText });
  };

  const handleChangeFormat = (format: NoteFormatType) => {
    setActiveFormat(format);
    syncCurrentSlot({ format });
    if (manualText && manualText.trim() !== '') {
      const recompiled = compileNoteText(selectedTemplate, fieldValues, format);
      setManualText(recompiled);
      syncCurrentSlot({ format, manualText: recompiled });
    }
  };

  const recordAdminAudit = (action: string, detail: string, tokenOverride?: string | null) => {
    const tokenToUse = tokenOverride ?? adminTokenRef.current ?? adminToken;
    if (!tokenToUse) return;
    fetch('/api/admin/audit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenToUse}`,
      },
      body: JSON.stringify({ action, detail }),
    }).catch(() => {
      // ignore non-blocking audit log errors
    });
  };

  const requireAdminAction = (contextMessage: string, action: () => void) => {
    if (isAdmin) {
      action();
      return;
    }
    pendingAdminActionRef.current = action;
    setAdminLoginContext(contextMessage);
    setIsAdminLoginOpen(true);
  };

  const handleOpenAdminLogin = () => {
    pendingAdminActionRef.current = null;
    setAdminLoginContext(null);
    setIsAdminLoginOpen(true);
  };

  const handleAdminLoginSuccess = (token: string, user: AdminUserSession) => {
    adminTokenRef.current = token;
    setAdminToken(token);
    setAdminUser(user);
    setIsAdminLoginOpen(false);
    setAdminLoginContext(null);

    const pending = pendingAdminActionRef.current;
    pendingAdminActionRef.current = null;

    setToastMessage(`Signed in as ${user.username}`);
    setTimeout(() => setToastMessage(null), 2200);

    if (pending) {
      pending();
    }
  };

  const handleAdminLogout = async () => {
    const tokenToRevoke = adminTokenRef.current ?? adminToken;
    adminTokenRef.current = null;
    setAdminToken(null);
    setAdminUser(null);
    setIsAdminConsoleOpen(false);
    setIsEditorModalOpen(false);

    if (tokenToRevoke) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenToRevoke}` },
        });
      } catch {
        // ignore network errors on logout
      }
    }

    setToastMessage('Signed out of Admin session');
    setTimeout(() => setToastMessage(null), 2000);
  };

  const handleOpenCreateTemplate = () => {
    requireAdminAction('Sign in as Ward Admin to create a new nursing note template.', () => {
      setEditingTemplate(null);
      setIsEditorModalOpen(true);
    });
  };

  const handleOpenEditTemplate = (templateToEdit: NoteTemplate) => {
    requireAdminAction(`Sign in as Ward Admin to edit "${templateToEdit.title}".`, () => {
      setEditingTemplate(templateToEdit);
      setIsEditorModalOpen(true);
    });
  };

  const handleSaveTemplate = (updatedTemplate: NoteTemplate) => {
    if (!isAdmin) return;
    const isDefault = isDefaultTemplateId(updatedTemplate.id);

    if (isDefault) {
      setModifiedTemplates((prev) => ({
        ...prev,
        [updatedTemplate.id]: { ...updatedTemplate, isModified: true },
      }));
      recordAdminAudit('Modified Standard Template', updatedTemplate.title);
      setToastMessage(`Template "${updatedTemplate.title}" customized & saved!`);
    } else {
      setCustomTemplates((prev) => {
        const existingIdx = prev.findIndex((t) => t.id === updatedTemplate.id);
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = updatedTemplate;
          recordAdminAudit('Updated Custom Template', updatedTemplate.title);
          return next;
        }
        recordAdminAudit('Created Custom Template', updatedTemplate.title);
        return [updatedTemplate, ...prev];
      });
      setToastMessage(`Custom template "${updatedTemplate.title}" saved!`);
    }

    if (selectedTemplate.id === updatedTemplate.id) {
      setSelectedTemplate({
        ...updatedTemplate,
        isModified: isDefault ? true : updatedTemplate.isModified,
      });
      const recompiled = compileNoteText(updatedTemplate, fieldValues, activeFormat);
      setManualText(recompiled);
      syncCurrentSlot({ templateId: updatedTemplate.id, manualText: recompiled });
    }

    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleRestoreTemplate = (templateId: string) => {
    const pristine = getInitialTemplateById(templateId);
    if (!pristine) return;

    requireAdminAction(`Sign in as Ward Admin to restore "${pristine.title}" to default.`, () => {
      setModifiedTemplates((prev) => {
        const next = { ...prev };
        delete next[templateId];
        return next;
      });

      if (selectedTemplate.id === templateId) {
        setSelectedTemplate(pristine);
        setFieldValues({});
        const recompiled = compileNoteText(pristine, {}, activeFormat);
        setManualText(recompiled);
        syncCurrentSlot({ templateId: pristine.id, manualText: recompiled });
      }

      recordAdminAudit('Restored Default Template', pristine.title);
      setToastMessage(`Restored "${pristine.title}" to default template`);
      setTimeout(() => setToastMessage(null), 2500);
    });
  };

  const handleRestoreAllDefaults = () => {
    const count = Object.keys(modifiedTemplates).length;
    if (count === 0) {
      setToastMessage('All templates are already at factory defaults');
      setTimeout(() => setToastMessage(null), 2000);
      return;
    }

    requireAdminAction('Sign in as Ward Admin to restore all templates to system defaults.', () => {
      setModifiedTemplates({});
      if (isDefaultTemplateId(selectedTemplate.id)) {
        const pristine = getInitialTemplateById(selectedTemplate.id);
        if (pristine) {
          setSelectedTemplate(pristine);
          setFieldValues({});
          const recompiled = compileNoteText(pristine, {}, activeFormat);
          setManualText(recompiled);
          syncCurrentSlot({ templateId: pristine.id, manualText: recompiled });
        }
      }
      recordAdminAudit('Restored All Defaults', `Reset ${count} modified templates`);
      setToastMessage('All templates restored to system defaults');
      setTimeout(() => setToastMessage(null), 2500);
    });
  };

  const handleDeleteCustomTemplate = (templateId: string) => {
    const target = customTemplates.find((t) => t.id === templateId);
    requireAdminAction(
      `Sign in as Ward Admin to delete "${target?.title || 'this custom template'}".`,
      () => {
        setCustomTemplates((prev) => prev.filter((t) => t.id !== templateId));
        if (selectedTemplate.id === templateId) {
          setSelectedTemplate(INITIAL_TEMPLATES[0]);
        }
        recordAdminAudit('Deleted Custom Template', target?.title || templateId);
        setToastMessage('Template deleted');
        setTimeout(() => setToastMessage(null), 2000);
      }
    );
  };

  const handleExportTemplates = () => {
    if (!isAdmin) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedBy: adminUser?.username || 'admin',
      customTemplates,
      modifiedTemplates,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nursechart_ward_templates_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    recordAdminAudit(
      'Exported Template Backup',
      `${customTemplates.length} custom, ${Object.keys(modifiedTemplates).length} modified`
    );
    setToastMessage('Ward template backup downloaded');
    setTimeout(() => setToastMessage(null), 2000);
  };

  const handleImportTemplates = (payload: {
    customTemplates?: unknown[];
    modifiedTemplates?: Record<string, unknown>;
  }) => {
    if (!isAdmin) return { importedCustom: 0, importedModified: 0 };

    let importedCustom = 0;
    let importedModified = 0;

    if (Array.isArray(payload.customTemplates)) {
      const validCustom = payload.customTemplates
        .filter(isValidTemplate)
        .map((t) => ({ ...t, isCustom: true }));
      if (validCustom.length > 0) {
        importedCustom = validCustom.length;
        setCustomTemplates((prev) => {
          const map = new Map(prev.map((t) => [t.id, t]));
          validCustom.forEach((t) => map.set(t.id, t));
          return Array.from(map.values());
        });
      }
    }

    if (payload.modifiedTemplates && typeof payload.modifiedTemplates === 'object' && !Array.isArray(payload.modifiedTemplates)) {
      const validMod: Record<string, NoteTemplate> = {};
      for (const [k, v] of Object.entries(payload.modifiedTemplates)) {
        if (isDefaultTemplateId(k) && isValidTemplate(v)) {
          validMod[k] = { ...v, id: k, isModified: true };
          importedModified++;
        }
      }
      if (importedModified > 0) {
        setModifiedTemplates((prev) => ({ ...prev, ...validMod }));
      }
    }

    if (importedCustom > 0 || importedModified > 0) {
      recordAdminAudit('Imported Template Backup', `${importedCustom} custom, ${importedModified} modified`);
    }

    return { importedCustom, importedModified };
  };

  if (!isAdmin) {
    return (
      <LoginGate
        onLoginSuccess={handleAdminLoginSuccess}
        isNightMode={isNightMode}
        onToggleNightMode={() => setIsNightMode((prev) => !prev)}
        colorTheme={colorTheme}
      />
    );
  }

  return (
    <div className={`flex flex-col h-screen ${isNightMode ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'} antialiased overflow-hidden font-sans transition-colors duration-200`}>
      {/* Top Header - hidden in Zen Mode to maximize note area */}
      {!isZenMode && (
        <Header
          onOpenCustomModal={handleOpenCreateTemplate}
          onOpenGuideModal={() => setIsGuideModalOpen(true)}
          onOpenCalculator={() => setIsCalculatorsOpen(true)}
          onOpenTimers={() => setIsTimersOpen(true)}
          activeTimerCount={activeTimerCount}
          activeView={activeNavView}
          onSelectView={(v) => {
            setActiveNavView(v);
            setMobileTab('library');
            if (v === 'procedures') {
              setViewMode('procedures');
              setActiveProcedureCategory('all_procedures');
            } else if (v === 'templates') {
              setViewMode('all');
              setActiveCategory('all');
            } else if (v === 'custom') {
              setViewMode('all');
              setActiveCategory('custom');
            } else if (v === 'favorites') {
              setViewMode('all');
              setActiveCategory('all');
            }
          }}
          customCount={customTemplates.length}
          isNightMode={isNightMode}
          onToggleNightMode={() => setIsNightMode((prev) => !prev)}
          colorTheme={colorTheme}
          onChangeColorTheme={setColorTheme}
          isAdmin={isAdmin}
          adminUsername={adminUser?.username || null}
          onOpenAdminLogin={handleOpenAdminLogin}
          onOpenAdminConsole={() => setIsAdminConsoleOpen(true)}
          onLogout={handleAdminLogout}
        />
      )}

      {/* Multi-Patient Bed / Room Switcher (100% Private, Client-Side) */}
      {!isZenMode && (
        <PatientWorklistBar
          slots={patientSlots}
          activeSlotId={activeSlotId}
          onSelectSlot={handleSelectSlot}
          onAddSlot={handleAddSlot}
          onRemoveSlot={handleRemoveSlot}
          onRenameSlot={handleRenameSlot}
          colorTheme={colorTheme}
        />
      )}

      {/* Mobile Mode Switcher */}
      <div className={`md:hidden flex items-center justify-around bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold ${isZenMode ? 'hidden' : ''}`}>
        <button
          onClick={() => setMobileTab('library')}
          className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg transition-colors ${
            mobileTab === 'library'
              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 ring-1 ring-blue-600/30 font-bold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Note Library ({filteredTemplates.length})</span>
        </button>
        <button
          onClick={() => setMobileTab('studio')}
          className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg transition-colors ${
            mobileTab === 'studio'
              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 ring-1 ring-blue-600/30 font-bold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <span>Note Studio</span>
        </button>
      </div>

      {/* Main 2-Pane Spacious Layout */}
      <main className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Pane: Template Library & Quick Shortcuts */}
        {!isZenMode && (
          <section
            className={`w-full md:w-80 lg:w-[350px] xl:w-[370px] shrink-0 flex flex-col h-full bg-white dark:bg-slate-900 z-10 transition-colors ${
              isSidebarCollapsed ? 'hidden' : mobileTab !== 'library' ? 'hidden md:flex' : 'flex'
            }`}
          >
            <TemplateSelector
              templates={filteredTemplates}
              allTemplates={allTemplates}
              selectedTemplateId={selectedTemplate.id}
              onSelectTemplate={handleSelectTemplate}
              favorites={favorites}
              onToggleFavorite={handleToggleFavorite}
              activeCategory={activeCategory}
              onChangeCategory={setActiveCategory}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              preferredFormat={activeFormat}
              colorTheme={colorTheme}
              viewMode={viewMode}
              onToggleViewMode={(mode) => {
                setViewMode(mode);
                if (mode === 'procedures') {
                  setActiveNavView('procedures');
                  setActiveProcedureCategory('all_procedures');
                } else {
                  setActiveNavView('templates');
                  setActiveCategory('all');
                }
              }}
              activeProcedureCategory={activeProcedureCategory}
              onChangeProcedureCategory={setActiveProcedureCategory}
              onEditTemplate={handleOpenEditTemplate}
              onRestoreTemplate={handleRestoreTemplate}
              onRestoreAllDefaults={handleRestoreAllDefaults}
              modifiedCount={Object.keys(modifiedTemplates).length}
              isAdmin={isAdmin}
            />
          </section>
        )}

        {/* Right Pane: Maximized Note Studio */}
        <section
          className={`flex-1 flex flex-col h-full min-w-0 ${
            !isZenMode && mobileTab !== 'studio' ? 'hidden md:flex' : 'flex'
          }`}
        >
          <NoteStudio
            template={selectedTemplate}
            noteText={noteOutput}
            onTextChange={handleTextChange}
            fieldValues={fieldValues}
            onFieldChange={handleFieldChange}
            onResetDefaults={handleResetDefaults}
            onDeleteCustomTemplate={handleDeleteCustomTemplate}
            onAppendSnippet={handleAppendSnippet}
            activeFormat={activeFormat}
            onChangeFormat={handleChangeFormat}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
            isZenMode={isZenMode}
            onToggleZenMode={() => setIsZenMode((prev) => !prev)}
            colorTheme={colorTheme}
            onEditTemplate={handleOpenEditTemplate}
            onRestoreTemplate={handleRestoreTemplate}
            onOpenCalculator={() => setIsCalculatorsOpen(true)}
            onOpenTimers={() => setIsTimersOpen(true)}
            activeTimerCount={activeTimerCount}
            isAdmin={isAdmin}
          />
        </section>
      </main>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2 animate-bounce">
          <CheckCircle2 className="w-4 h-4 text-teal-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Modals */}
      <TemplateEditorModal
        isOpen={isEditorModalOpen}
        onClose={() => setIsEditorModalOpen(false)}
        template={editingTemplate}
        onSaveTemplate={handleSaveTemplate}
        onRestoreDefault={handleRestoreTemplate}
        colorTheme={colorTheme}
      />

      <ClinicalGuideModal
        isOpen={isGuideModalOpen}
        onClose={() => setIsGuideModalOpen(false)}
      />

      <ClinicalCalculatorsModal
        isOpen={isCalculatorsOpen}
        onClose={() => setIsCalculatorsOpen(false)}
        onInsertSnippet={handleAppendSnippet}
        colorTheme={colorTheme}
        activeBedLabel={patientSlots.find((s) => s.id === activeSlotId)?.bedLabel}
      />

      <ShiftTimersWidget
        isOpen={isTimersOpen}
        onClose={() => setIsTimersOpen(false)}
        colorTheme={colorTheme}
        onTimerCountChange={setActiveTimerCount}
      />

      <AdminLoginModal
        isOpen={isAdminLoginOpen}
        onClose={() => {
          setIsAdminLoginOpen(false);
          setAdminLoginContext(null);
          pendingAdminActionRef.current = null;
        }}
        onLoginSuccess={handleAdminLoginSuccess}
        actionContext={adminLoginContext}
        colorTheme={colorTheme}
      />

      <AdminConsoleModal
        isOpen={isAdminConsoleOpen}
        onClose={() => setIsAdminConsoleOpen(false)}
        adminUser={adminUser}
        authToken={adminToken}
        onLogout={handleAdminLogout}
        totalTemplatesCount={allTemplates.length}
        customTemplates={customTemplates}
        modifiedTemplates={modifiedTemplates}
        activeBedsCount={patientSlots.length}
        onCreateTemplate={handleOpenCreateTemplate}
        onEditTemplate={handleOpenEditTemplate}
        onDeleteCustomTemplate={handleDeleteCustomTemplate}
        onRestoreTemplate={handleRestoreTemplate}
        onRestoreAllDefaults={handleRestoreAllDefaults}
        onImportTemplates={handleImportTemplates}
        onExportTemplates={handleExportTemplates}
        colorTheme={colorTheme}
      />
    </div>
  );
}
