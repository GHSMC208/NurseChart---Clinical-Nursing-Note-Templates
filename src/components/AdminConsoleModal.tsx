import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ShieldCheck,
  LogOut,
  PlusCircle,
  Edit3,
  Trash2,
  RotateCcw,
  Download,
  Upload,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { NoteTemplate } from '../data/templates';
import { ColorTheme, THEMES } from '../utils/theme';
import { AdminUserSession } from './AdminLoginModal';

interface AuditEntry {
  id: string;
  timestamp: string;
  username: string;
  action: string;
  detail: string;
}

interface AdminConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminUser: AdminUserSession | null;
  authToken: string | null;
  onLogout: () => void;
  totalTemplatesCount: number;
  customTemplates: NoteTemplate[];
  modifiedTemplates: Record<string, NoteTemplate>;
  activeBedsCount: number;
  onCreateTemplate: () => void;
  onEditTemplate: (template: NoteTemplate) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
  onRestoreTemplate: (templateId: string) => void;
  onRestoreAllDefaults: () => void;
  onImportTemplates: (payload: { customTemplates?: unknown[]; modifiedTemplates?: Record<string, unknown> }) => {
    importedCustom: number;
    importedModified: number;
  };
  onExportTemplates: () => void;
  colorTheme?: ColorTheme;
}

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  isOpen,
  onClose,
  adminUser,
  authToken,
  onLogout,
  totalTemplatesCount,
  customTemplates,
  modifiedTemplates,
  activeBedsCount,
  onCreateTemplate,
  onEditTemplate,
  onDeleteCustomTemplate,
  onRestoreTemplate,
  onRestoreAllDefaults,
  onImportTemplates,
  onExportTemplates,
  colorTheme = 'blue',
}) => {
  const [activeTab, setActiveTab] = useState<'templates' | 'backup' | 'activity'>('templates');
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const theme = THEMES[colorTheme] || THEMES.blue;
  const modifiedList = Object.values(modifiedTemplates);

  const fetchAuditLog = async () => {
    if (!authToken) return;
    setIsLoadingAudit(true);
    setAuditError(null);
    try {
      const res = await fetch('/api/admin/audit', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        setAuditError('Unable to load activity log. Your session may have expired.');
        return;
      }
      const data = await res.json();
      setAuditEntries(Array.isArray(data?.entries) ? data.entries : []);
    } catch {
      setAuditError('Network error while loading activity log.');
    } finally {
      setIsLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'activity') {
      fetchAuditLog();
    }
  }, [isOpen, activeTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !adminUser) return null;

  const formatTime = (msOrIso: number | string) => {
    try {
      const d = new Date(msOrIso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch {
      return '--:--';
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportStatus(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') {
        setImportStatus({ type: 'error', message: 'Invalid JSON configuration file.' });
        return;
      }
      const result = onImportTemplates(parsed);
      if (result.importedCustom === 0 && result.importedModified === 0) {
        setImportStatus({ type: 'error', message: 'No valid templates were found in this file.' });
      } else {
        setImportStatus({
          type: 'success',
          message: `Imported ${result.importedCustom} custom and ${result.importedModified} modified templates.`,
        });
      }
    } catch {
      setImportStatus({ type: 'error', message: 'Could not read JSON file. Please check the file format.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-console-title"
    >
      <div
        className="w-full max-w-3xl max-h-[86vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-lg ${theme.primaryBtn} flex items-center justify-center shrink-0`}>
              <ShieldCheck className="w-4.5 h-4.5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 id="admin-console-title" className="text-base font-bold text-slate-900 dark:text-white truncate">
                Ward Admin Console
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                <span>Signed in as <strong className="font-semibold text-slate-700 dark:text-slate-200">{adminUser.username}</strong></span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Session until {formatTime(adminUser.expiresAt)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/70 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close admin console"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
          <div className="px-5 py-3 border-r border-b sm:border-b-0 border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Templates</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
              {totalTemplatesCount}
            </div>
          </div>
          <div className="px-5 py-3 sm:border-r border-b sm:border-b-0 border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Custom Notes</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
              {customTemplates.length}
            </div>
          </div>
          <div className="px-5 py-3 border-r border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Modified Defaults</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
              {modifiedList.length}
            </div>
          </div>
          <div className="px-5 py-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active Bed Slots</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
              {activeBedsCount}
            </div>
          </div>
        </div>

        {/* Segmented Navigation Bar */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('templates')}
              className={`px-3 py-1.5 font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'templates'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Template Library
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backup')}
              className={`px-3 py-1.5 font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'backup'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Backup & Restore
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('activity')}
              className={`px-3 py-1.5 font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'activity'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Session Activity
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onCreateTemplate();
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${theme.primaryBtn}`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>New Template</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'templates' && (
            <>
              {/* Custom Templates Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Custom Ward Templates ({customTemplates.length})
                  </h3>
                </div>

                {customTemplates.length === 0 ? (
                  <div className="py-8 px-4 text-center border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/50 dark:bg-slate-800/30">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      No custom templates created yet
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Create standardized ward-specific nursing note templates for your unit.
                    </p>
                  </div>
                ) : (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                    {customTemplates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {tpl.title}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            <span>{tpl.categoryLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{tpl.fields.length} fields</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onEditTemplate(tpl);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomTemplate(tpl.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Modified Default Templates Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Modified Standard Templates ({modifiedList.length})
                  </h3>
                  {modifiedList.length > 0 && (
                    <button
                      type="button"
                      onClick={onRestoreAllDefaults}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/70 rounded-md transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore All Defaults</span>
                    </button>
                  )}
                </div>

                {modifiedList.length === 0 ? (
                  <div className="py-6 px-4 text-center border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/50 dark:bg-slate-800/30">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      All built-in hospital templates are currently at factory defaults.
                    </p>
                  </div>
                ) : (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                    {modifiedList.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {tpl.title}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            <span>{tpl.categoryLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{tpl.fields.length} fields</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onEditTemplate(tpl);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRestoreTemplate(tpl.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-md transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'backup' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Ward Configuration Backup & Transfer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Export custom and modified nursing templates as a JSON bundle to deploy across ward workstations, or import an existing backup.
                </p>
              </div>

              {importStatus && (
                <div
                  role="status"
                  className={`px-4 py-3 rounded-lg border text-xs flex items-center gap-2 ${
                    importStatus.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {importStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{importStatus.message}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Export Templates</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Downloads {customTemplates.length} custom and {modifiedList.length} modified templates as JSON.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onExportTemplates}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${theme.primaryBtn}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Backup (.json)</span>
                  </button>
                </div>

                <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Import Templates</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Merges validated templates from a NurseChart JSON backup into this workstation.
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Select Backup File</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'activity' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Server-Verified Admin Activity
                </h3>
                <button
                  type="button"
                  onClick={fetchAuditLog}
                  disabled={isLoadingAudit}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAudit ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {auditError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{auditError}</span>
                </div>
              )}

              {isLoadingAudit && auditEntries.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Loading activity log...
                </div>
              ) : auditEntries.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                  No admin actions recorded yet in this server session.
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                  {auditEntries.map((entry) => (
                    <div key={entry.id} className="px-4 py-2.5 flex items-start justify-between gap-4 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white">{entry.action}</div>
                        {entry.detail && (
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5 truncate">{entry.detail}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 shrink-0 font-mono tabular-nums">
                        <span>{entry.username}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTime(entry.timestamp)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
