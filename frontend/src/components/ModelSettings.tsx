import { Fragment, useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, KeyRound, LoaderCircle, LockKeyhole, Plus, ShieldCheck, SlidersHorizontal, Trash2, X } from 'lucide-react';

type ProviderName = 'OpenAI' | 'Anthropic' | 'Google';
type Provider = { provider: ProviderName; availableModels: string[]; selectedModels: string[]; apiKeyConfigured: boolean };
type DefaultModel = { provider: ProviderName; model: string } | null;
type PageData = { providers: Provider[]; defaultModel: DefaultModel };
type Toast = { kind: 'success' | 'error'; text: string };

const providerInfo: Record<ProviderName, { description: string; modelHint: string }> = {
  OpenAI: { description: 'GPT models for care conversations and reasoning', modelHint: 'sk-…' },
  Anthropic: { description: 'Claude models for careful, long-context responses', modelHint: 'sk-ant-…' },
  Google: { description: 'Gemini models for fast multimodal workflows', modelHint: 'AIza…' },
};
const providerNames: ProviderName[] = ['OpenAI', 'Anthropic', 'Google'];

export default function ModelSettings({ apiBaseUrl, sessionToken }: { apiBaseUrl: string; sessionToken: string }) {
  const [data, setData] = useState<PageData>({ providers: [], defaultModel: null });
  const [defaultSelection, setDefaultSelection] = useState('');
  const [loading, setLoading] = useState(true);
  const [providerDrawer, setProviderDrawer] = useState(false);
  const [modelDialog, setModelDialog] = useState(false);
  const [expanded, setExpanded] = useState<ProviderName | null>(null);
  const [provider, setProvider] = useState<ProviderName>('OpenAI');
  const [apiKey, setApiKey] = useState('');
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [providerToDelete, setProviderToDelete] = useState<ProviderName | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);

  const configuredProviders = useMemo(() => new Set(data.providers.map((item) => item.provider)), [data.providers]);
  const availableToAdd = providerNames.filter((item) => !configuredProviders.has(item));

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(Array.isArray(payload.message) ? payload.message.join(' ') : payload.message ?? 'Model settings request failed.');
    return payload as T;
  }

  async function load() {
    setLoading(true);
    setError('');
    try {
      const loaded = await request<PageData>('/admin/models');
      setData(loaded);
      setDefaultSelection(loaded.defaultModel ? `${loaded.defaultModel.provider}::${loaded.defaultModel.model}` : '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load model settings.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [sessionToken]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function openProviderDrawer() {
    setProvider(availableToAdd[0] ?? 'OpenAI');
    setApiKey('');
    setError('');
    setProviderDrawer(true);
  }

  async function validateProvider() {
    setBusy('validate');
    setError('');
    try {
      const result = await request<{ models: string[] }>('/admin/models/validate', {
        method: 'POST', body: JSON.stringify({ provider, apiKey }),
      });
      if (!result.models.length) throw new Error('No supported chat models were returned for this provider key.');
      const existing = data.providers.find((item) => item.provider === provider);
      setAvailableModels(result.models);
      setSelectedModels((existing?.selectedModels ?? []).filter((model) => result.models.includes(model)));
      setProviderDrawer(false);
      setModelDialog(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Provider validation failed.');
    } finally {
      setBusy('');
    }
  }

  function openModelPicker(item: Provider) {
    setProvider(item.provider);
    setApiKey('');
    setAvailableModels(item.availableModels);
    setSelectedModels(item.selectedModels);
    setError('');
    setModelDialog(true);
  }

  async function saveProvider() {
    if (!selectedModels.length) return;
    setBusy('save');
    setError('');
    try {
      await request(`/admin/models/${provider}`, {
        method: 'PUT', body: JSON.stringify({ selectedModels, ...(apiKey ? { apiKey } : {}) }),
      });
      await load();
      setExpanded(provider);
      setModelDialog(false);
      setApiKey('');
      setToast({ kind: 'success', text: `${provider} settings saved.` });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save provider settings.');
    } finally {
      setBusy('');
    }
  }

  async function saveDefault(providerName: ProviderName, model: string) {
    setBusy('default-global');
    try {
      await request('/admin/models/default', { method: 'PUT', body: JSON.stringify({ provider: providerName, model }) });
      setData((current) => ({ ...current, defaultModel: { provider: providerName, model } }));
      setDefaultSelection(`${providerName}::${model}`);
      setToast({ kind: 'success', text: `${model} is now the default care model.` });
    } catch (cause) {
      setToast({ kind: 'error', text: cause instanceof Error ? cause.message : 'Could not update the default model.' });
    } finally {
      setBusy('');
    }
  }

  async function deleteProvider() {
    if (!providerToDelete) return;
    const removed = providerToDelete;
    setBusy(`delete-${removed}`);
    try {
      await request(`/admin/models/${removed}`, { method: 'DELETE' });
      await load();
      setProviderToDelete(null);
      setToast({ kind: 'success', text: `${removed} was deleted.` });
    } catch (cause) {
      setToast({ kind: 'error', text: cause instanceof Error ? cause.message : 'Could not delete provider.' });
    } finally {
      setBusy('');
    }
  }

  return <section className="model-settings-page">
    {toast && <div className={`model-toast ${toast.kind}`} role="status">{toast.text}</div>}
    <header className="model-settings-heading">
      <div><span className="eyebrow">CONFIGURATION</span><h1>Model settings</h1><p>Connect model providers and choose which models are available to the care assistant.</p></div>
      <button className="model-primary-button" onClick={openProviderDrawer} disabled={!availableToAdd.length}><Plus size={16} /> Add provider</button>
    </header>

    <section className="global-default-card">
      <div className="global-default-copy"><span className="global-default-icon"><SlidersHorizontal size={17} /></span><div><h2>Default model</h2><p>Choose the model Care Desk uses by default, from any configured provider.</p></div></div>
      <div className="global-default-controls"><select aria-label="Select default model" value={defaultSelection} onChange={(event) => setDefaultSelection(event.target.value)} disabled={loading || data.providers.every((item) => !item.selectedModels.length)}><option value="">Select a default model</option>{data.providers.map((item) => item.selectedModels.length > 0 && <optgroup key={item.provider} label={item.provider}>{item.selectedModels.map((model) => <option key={`${item.provider}::${model}`} value={`${item.provider}::${model}`}>{model}</option>)}</optgroup>)}</select><button className="model-primary-button" disabled={!defaultSelection || (data.defaultModel !== null && defaultSelection === `${data.defaultModel.provider}::${data.defaultModel.model}`) || busy === 'default-global'} onClick={() => { const [providerName, ...modelParts] = defaultSelection.split('::'); const model = modelParts.join('::'); if (providerNames.includes(providerName as ProviderName) && model) void saveDefault(providerName as ProviderName, model); }}>{busy === 'default-global' ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Set as default</button></div>
      {data.defaultModel && <p className="global-default-current">Current default: <strong>{data.defaultModel.provider}</strong> · {data.defaultModel.model}</p>}
    </section>

    {error && !providerDrawer && !modelDialog && <div className="model-error" role="alert">{error}<button onClick={() => void load()}>Retry</button></div>}
    {loading ? <div className="model-loading"><LoaderCircle className="spin" size={22} /> Loading saved providers…</div> : data.providers.length === 0 ? <div className="model-empty"><span><SlidersHorizontal size={20} /></span><h2>No model providers configured</h2><p>Add a provider to make its models available for Care Desk conversations.</p><button className="model-primary-button" onClick={openProviderDrawer}><Plus size={15} /> Add your first provider</button></div> : <div className="model-table-wrap"><table className="model-table"><thead><tr><th>Provider</th><th>Available to Care Desk</th><th>API key</th><th>Actions</th></tr></thead><tbody>{data.providers.map((item) => {
      const isExpanded = expanded === item.provider;
      const isDefaultProvider = data.defaultModel?.provider === item.provider;
      return <Fragment key={item.provider}>
        <tr className="provider-row" onClick={() => setExpanded(isExpanded ? null : item.provider)}>
          <td><button className="provider-expand" aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${item.provider}`}><span>{isExpanded ? '−' : '+'}</span><strong>{item.provider}</strong></button></td>
          <td>{item.selectedModels.length} selected model{item.selectedModels.length === 1 ? '' : 's'}</td>
          <td><span className="key-status"><LockKeyhole size={13} /> Configured</span></td>
          <td><button className="model-delete-button" disabled={busy === `delete-${item.provider}`} onClick={(event) => { event.stopPropagation(); setProviderToDelete(item.provider); }}><Trash2 size={14} /> Delete</button></td>
        </tr>
        {isExpanded && <tr className="provider-details"><td colSpan={4}>
          <div className="provider-details-heading"><div><strong>Selected models</strong><p>Choose which models users can run in their Care Desk conversations.</p></div><button className="model-secondary-button" onClick={() => openModelPicker(item)}><Plus size={14} /> Add models</button></div>
          {item.selectedModels.length ? <div className="model-chips">{item.selectedModels.map((model) => <span key={model}>{model}{isDefaultProvider && data.defaultModel?.model === model && <b>DEFAULT</b>}</span>)}</div> : <p className="model-muted">No models selected yet.</p>}
        </td></tr>}
      </Fragment>;
    })}</tbody></table></div>}

    <div className="model-security-note"><ShieldCheck size={16} /><span>Provider keys are encrypted by the backend and are never returned to the browser.</span></div>

    {providerDrawer && <div className="model-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setProviderDrawer(false); }}><aside className="model-drawer" role="dialog" aria-modal="true" aria-labelledby="provider-drawer-title"><header><div><span className="eyebrow">NEW CONNECTION</span><h2 id="provider-drawer-title">Add model provider</h2></div><button className="model-icon-button" onClick={() => setProviderDrawer(false)} aria-label="Close"><X size={18} /></button></header><p className="model-drawer-copy">Connect a provider account, then select the models that can power Care Desk.</p><label className="model-field-label" htmlFor="model-provider">Provider</label><select id="model-provider" value={provider} onChange={(event) => setProvider(event.target.value as ProviderName)}>{providerNames.filter((item) => !configuredProviders.has(item)).map((item) => <option key={item} value={item}>{item}</option>)}</select><p className="model-provider-description">{providerInfo[provider].description}</p><label className="model-field-label" htmlFor="provider-key">API key</label><input id="provider-key" type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={providerInfo[provider].modelHint} /><p className="model-key-hint">The backend checks the key and retrieves the provider’s supported chat models.</p>{error && <p className="model-inline-error" role="alert">{error}</p>}<footer><button className="model-secondary-button" onClick={() => setProviderDrawer(false)}>Cancel</button><button className="model-primary-button" onClick={() => void validateProvider()} disabled={!apiKey.trim() || busy === 'validate'}>{busy === 'validate' ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} {busy === 'validate' ? 'Validating…' : 'Validate provider'}</button></footer></aside></div>}

    {modelDialog && <div className="model-overlay model-dialog-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModelDialog(false); setError(''); } }}><section className="model-dialog" role="dialog" aria-modal="true" aria-labelledby="available-models-title"><header><div><span className="eyebrow">{provider}</span><h2 id="available-models-title">Select available models</h2><p>Choose which models are available in Care Desk.</p></div><button className="model-icon-button" onClick={() => setModelDialog(false)} aria-label="Close"><X size={18} /></button></header><div className="model-option-list">{availableModels.length === 0 ? <p className="model-empty-option">No models were returned for this provider key.</p> : availableModels.map((model) => <label key={model} className="model-option"><input type="checkbox" checked={selectedModels.includes(model)} onChange={() => setSelectedModels((current) => current.includes(model) ? current.filter((item) => item !== model) : [...current, model])} /><span><strong>{model}</strong>{data.defaultModel?.provider === provider && data.defaultModel.model === model && <small>Current default</small>}</span></label>)}</div>{error && <p className="model-inline-error" role="alert">{error}</p>}<footer><button className="model-secondary-button" onClick={() => { setModelDialog(false); setError(''); }}>Cancel</button><button className="model-primary-button" onClick={() => void saveProvider()} disabled={!selectedModels.length || busy === 'save'}>{busy === 'save' ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} {busy === 'save' ? 'Saving…' : 'Save models'}</button></footer></section></div>}

    {providerToDelete && <div className="model-overlay model-dialog-overlay"><section className="model-confirm" role="alertdialog" aria-modal="true" aria-labelledby="delete-provider-title"><span className="model-confirm-icon"><Trash2 size={18} /></span><h2 id="delete-provider-title">Delete {providerToDelete}?</h2><p>This removes its saved API key and selected models. If it is the default provider, the default model will also be cleared.</p><footer><button className="model-secondary-button" onClick={() => setProviderToDelete(null)}>Cancel</button><button className="model-danger-button" onClick={() => void deleteProvider()} disabled={busy.startsWith('delete-')}>{busy.startsWith('delete-') ? 'Deleting…' : 'Delete provider'}</button></footer></section></div>}
  </section>;
}

