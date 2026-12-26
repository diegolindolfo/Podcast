import { useStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { 
  Info, 
  Trash2, 
  Check, 
  X, 
  Zap, 
  Palette,
  Image as ImageIcon,
  RotateCcw,
  AlertCircle,
  SkipBack,
  SkipForward,
  Upload,
  Download,
  Loader2,
  BarChart3
} from 'lucide-react';
import { 
  DownloadsIcon, 
  HistoryIcon, 
  SettingsIcon as CustomSettingsIcon 
} from './CustomIcons';
import { deleteDownloadedEpisode } from '../services/downloader';
import { getPodcastFeed } from '../services/api';
import { formatListeningTotal } from '../services/stats';
import { generateOpml, parseOpmlFeeds } from '../utils';
import { useState, useRef, ReactNode, ChangeEvent } from 'react';
import { clsx } from 'clsx';
import { motion, AnimatePresence } from 'motion/react';

const THEMES = [
  { name: 'Bento Limão (Neon)', value: 'bento-lime', color: '#D9F99D' },
  { name: 'Padrão (Roxo)', value: 'default', color: '#8b5cf6' },
  { name: 'Menta Escuro', value: 'frosted-mint', color: '#34d399' },
  { name: 'Lavanda Escuro', value: 'lavender-veil', color: '#f472b6' },
  { name: 'Céu Noturno', value: 'alice-blue', color: '#38bdf8' },
  { name: 'Âmbar Escuro', value: 'almond-cream', color: '#fbbf24' },
  { name: 'Carbono', value: 'carbon-black', color: '#e5e5e5' },
  { name: 'Floresta', value: 'celadon', color: '#4ade80' },
];

interface SectionProps {
  title: string;
  children: ReactNode;
}

const Section = ({ title, children }: SectionProps) => (
  <section>
    <h2 className="text-xs font-bold uppercase text-text-muted mb-3 px-1">{title}</h2>
    <div className="bg-bg-surface rounded-2xl overflow-hidden border border-border-subtle">
      {children}
    </div>
  </section>
);

interface SettingItemProps {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
}

const SettingItem = ({ icon, title, subtitle, children, active, onClick }: SettingItemProps) => (
  <div 
    className={clsx(
      "flex items-center justify-between p-4 transition-colors",
      onClick ? "cursor-pointer hover:bg-bg-surface-hover" : ""
    )}
    onClick={onClick}
  >
    <div className="flex items-center gap-3">
      <div className={clsx(
        "p-2 rounded-lg transition-colors",
        active ? "bg-accent-main/10 text-accent-main" : "bg-bg-surface-hover text-text-muted"
      )}>
        {icon}
      </div>
      <div>
        <span className="font-semibold block text-text-main text-sm">{title}</span>
        {subtitle && <span className="text-xs text-text-muted">{subtitle}</span>}
      </div>
    </div>
    {children}
  </div>
);

const Divider = () => <div className="h-px bg-border-subtle mx-4" />;

export function Settings() {
  const { 
    downloads, 
    subscriptions, 
    subscribe,
    history, 
    listeningStats,
    clearSubscriptions, 
    clearDownloads, 
    clearHistory,
    clearListeningStats,
    settings,
    updateSettings,
    theme,
    setTheme
  } = useStore(useShallow((s) => ({
    downloads: s.downloads,
    subscriptions: s.subscriptions,
    subscribe: s.subscribe,
    history: s.history,
    listeningStats: s.listeningStats,
    clearSubscriptions: s.clearSubscriptions,
    clearDownloads: s.clearDownloads,
    clearHistory: s.clearHistory,
    clearListeningStats: s.clearListeningStats,
    settings: s.settings,
    updateSettings: s.updateSettings,
    theme: s.theme,
    setTheme: s.setTheme,
  })));
  
  const [confirming, setConfirming] = useState<'downloads' | 'subscriptions' | 'history' | 'stats' | 'images' | 'reset' | null>(null);
  const [message, setMessage] = useState<{ text: string, type: 'success' | 'error' } | null>(null);
  const [importingOpml, setImportingOpml] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalDownloadSize = downloads.reduce((acc, curr) => acc + (curr.size || 0), 0);
  const formattedSize = (totalDownloadSize / (1024 * 1024)).toFixed(1);

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMessage({ text, type });
    setTimeout(() => setMessage(null), 3000);
  };

  const handleClearDownloads = async () => {
    for (const download of downloads) {
      await deleteDownloadedEpisode(download.id, download.audioUrl);
    }
    await clearDownloads();
    setConfirming(null);
    showMessage('Downloads removidos');
  };

  const handleClearSubscriptions = async () => {
    await clearSubscriptions();
    setConfirming(null);
    showMessage('Inscrições removidas');
  };

  const handleClearHistory = async () => {
    await clearHistory();
    setConfirming(null);
    showMessage('Histórico limpo');
  };

  const handleClearStats = async () => {
    await clearListeningStats();
    setConfirming(null);
    showMessage('Estatísticas limpas');
  };

  const handleClearImageCache = async () => {
    try {
      await caches.delete('podcast-image-cache-v1');
      setConfirming(null);
      showMessage('Cache de imagens limpo');
    } catch {
      showMessage('Falha ao limpar cache de imagens', 'error');
    }
  };

  const handleResetAll = async () => {
    try {
      await handleClearDownloads();
      await clearSubscriptions();
      await clearHistory();
      await clearListeningStats();
      await updateSettings({ autoDownload: false, autoDelete: false });
      setTheme('default');
      setConfirming(null);
      showMessage('Todas as configurações foram resetadas');
    } catch {
      showMessage('Erro ao resetar configurações', 'error');
    }
  };

  const handleExportOpml = () => {
    if (subscriptions.length === 0) {
      showMessage('Você ainda não possui inscrições para exportar.', 'error');
      return;
    }
    const xml = generateOpml(subscriptions);
    const blob = new Blob([xml], { type: 'text/x-opml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `podcasts-backup-${new Date().toISOString().slice(0, 10)}.opml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showMessage('Arquivo OPML exportado com sucesso!');
  };

  const handleImportOpml = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportingOpml(true);
    try {
      const text = await file.text();
      const entries = parseOpmlFeeds(text);
      if (entries.length === 0) {
        showMessage('Nenhum feed RSS encontrado no arquivo OPML.', 'error');
        return;
      }

      const existingUrls = new Set(subscriptions.map(s => s.feedUrl));
      let importedCount = 0;

      for (const entry of entries) {
        if (existingUrls.has(entry.xmlUrl)) continue;
        existingUrls.add(entry.xmlUrl);

        let collectionName = entry.title || entry.xmlUrl;
        let artistName = 'Podcast RSS';
        let artworkUrl600 = '/icon-512.png';

        try {
          const feed = await getPodcastFeed(entry.xmlUrl);
          if (feed?.title) collectionName = feed.title;
          if (feed?.itunes?.author || feed?.creator) {
            artistName = feed.itunes?.author || feed.creator;
          }
          if (typeof feed?.['itunes:image'] === 'string') {
            artworkUrl600 = feed['itunes:image'];
          } else if (feed?.['itunes:image']?.$?.href) {
            artworkUrl600 = feed['itunes:image'].$.href;
          } else if (feed?.itunes?.image) {
            artworkUrl600 = feed.itunes.image;
          } else if (feed?.image?.url) {
            artworkUrl600 = feed.image.url;
          }
        } catch {
          // Subscribe even if the initial feed fetch fails
        }

        // Stable numeric ID derived from the feed URL
        let hash = 0;
        for (let i = 0; i < entry.xmlUrl.length; i++) {
          hash = ((hash << 5) - hash + entry.xmlUrl.charCodeAt(i)) | 0;
        }
        const collectionId = Math.abs(hash) || Date.now();

        await subscribe({
          collectionId,
          collectionName,
          artistName,
          artworkUrl600,
          feedUrl: entry.xmlUrl
        });
        importedCount++;
      }

      if (importedCount > 0) {
        showMessage(`${importedCount} podcast(s) importado(s) com sucesso!`);
      } else {
        showMessage('Todos os podcasts do arquivo já estavam na sua biblioteca.');
      }
    } catch {
      showMessage('Erro ao ler o arquivo OPML.', 'error');
    } finally {
      setImportingOpml(false);
    }
  };

  const Toggle = ({ enabled, onToggle }: { enabled: boolean, onToggle: () => void }) => (
    <button 
      onClick={onToggle}
      className={clsx(
        "w-10 h-5 rounded-full transition-all relative",
        enabled ? "bg-accent-main" : "bg-bg-surface-hover"
      )}
    >
      <div 
        className={clsx(
          "absolute top-1 w-3 h-3 bg-white rounded-full transition-all",
          enabled ? "left-6" : "left-1"
        )}
      />
    </button>
  );

  return (
    <div className="p-4 pb-32 min-h-screen bg-bg-main">
      <div className="pt-safe pb-6">
        <h1 className="text-3xl font-bold tracking-tight text-text-main">Configurações</h1>
        <p className="text-text-muted text-sm mt-1">Personalize sua experiência</p>
      </div>

      <AnimatePresence>
        {message && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={clsx(
              "fixed top-6 left-6 right-6 z-[60] p-4 rounded-xl shadow-xl flex items-center gap-3 border backdrop-blur-lg",
              message.type === 'success' 
                ? "bg-bg-surface border-emerald-500/20 text-emerald-500" 
                : "bg-bg-surface border-red-500/20 text-red-500"
            )}
          >
            {message.type === 'success' ? <Check size={20} /> : <AlertCircle size={20} />}
            <p className="text-sm font-medium">{message.text}</p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="space-y-6 max-w-2xl mx-auto">

        {/* Appearance Section */}
        <Section title="Aparência">
          <div className="p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-accent-main/10 text-accent-main">
                <Palette size={20} />
              </div>
              <div>
                <span className="font-semibold block text-text-main text-sm">Tema do App</span>
                <span className="text-xs text-text-muted">Escolha a paleta de cores principal</span>
              </div>
            </div>
            
            <div className="grid grid-cols-7 gap-2">
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  onClick={() => setTheme(t.value)}
                  className={clsx(
                    "aspect-square rounded-full transition-all relative flex items-center justify-center border-2",
                    theme === t.value ? "border-white" : "border-transparent"
                  )}
                  style={{ backgroundColor: t.color }}
                  title={t.name}
                >
                  {theme === t.value && <Check size={14} className="text-white" />}
                </button>
              ))}
            </div>
          </div>
        </Section>

        {/* Intelligent Management Section */}
        <Section title="Gerenciamento Inteligente">
          <SettingItem 
            icon={<DownloadsIcon size={20} />}
            title="Auto-download"
            subtitle="Baixar novos episódios automaticamente"
            active={settings.autoDownload}
          >
            <Toggle 
              enabled={settings.autoDownload} 
              onToggle={() => updateSettings({ autoDownload: !settings.autoDownload })} 
            />
          </SettingItem>
          <Divider />
          <SettingItem 
            icon={<Zap size={20} />}
            title="Auto-delete"
            subtitle="Apagar episódios ouvidos após 24h"
            active={settings.autoDelete}
          >
            <Toggle 
              enabled={settings.autoDelete} 
              onToggle={() => updateSettings({ autoDelete: !settings.autoDelete })} 
            />
          </SettingItem>
        </Section>

        {/* Playback Section */}
        <Section title="Reprodução">
          <SettingItem 
            icon={<SkipBack size={20} />}
            title="Retroceder"
            subtitle="Tempo ao voltar o áudio"
          >
            <select
              value={settings.skipBackward || 15}
              onChange={(e) => updateSettings({ skipBackward: Number(e.target.value) })}
              className="bg-bg-surface-hover text-text-main text-xs font-semibold rounded-lg p-2 border border-border-subtle focus:outline-none"
            >
              {[10, 15, 30, 45, 60].map(s => (
                <option key={s} value={s}>{s}s</option>
              ))}
            </select>
          </SettingItem>
          <Divider />
          <SettingItem 
            icon={<SkipForward size={20} />}
            title="Avançar"
            subtitle="Tempo ao avançar o áudio"
          >
            <select
              value={settings.skipForward || 30}
              onChange={(e) => updateSettings({ skipForward: Number(e.target.value) })}
              className="bg-bg-surface-hover text-text-main text-xs font-semibold rounded-lg p-2 border border-border-subtle focus:outline-none"
            >
              {[10, 15, 30, 45, 60].map(s => (
                <option key={s} value={s}>{s}s</option>
              ))}
            </select>
          </SettingItem>
        </Section>

        {/* Storage Section */}
        <Section title="Armazenamento">
          <SettingItem 
            icon={<DownloadsIcon size={20} />}
            title="Áudio Baixado"
            subtitle={`${formattedSize} MB utilizados`}
            active={true}
          >
            {downloads.length > 0 && (
              confirming === 'downloads' ? (
                <div className="flex items-center gap-1 bg-bg-surface-hover rounded-lg p-1 border border-border-subtle">
                  <button onClick={handleClearDownloads} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded-md"><Check size={16} /></button>
                  <button onClick={() => setConfirming(null)} className="p-1.5 text-text-muted hover:bg-border-subtle rounded-md"><X size={16} /></button>
                </div>
              ) : (
                <button onClick={() => setConfirming('downloads')} className="text-red-500 hover:bg-red-500/10 p-2 rounded-lg transition-all">
                  <Trash2 size={20} />
                </button>
              )
            )}
          </SettingItem>
          <Divider />
          <SettingItem 
            icon={<ImageIcon size={20} />}
            title="Cache de Imagens"
            subtitle="Limpar capas salvas"
          >
            {confirming === 'images' ? (
              <div className="flex items-center gap-1 bg-bg-surface-hover rounded-lg p-1 border border-border-subtle">
                <button onClick={handleClearImageCache} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded-md"><Check size={16} /></button>
                <button onClick={() => setConfirming(null)} className="p-1.5 text-text-muted hover:bg-border-subtle rounded-md"><X size={16} /></button>
              </div>
            ) : (
              <button onClick={() => setConfirming('images')} className="text-red-500 hover:bg-red-500/10 p-2 rounded-lg transition-all">
                <Trash2 size={20} />
              </button>
            )}
          </SettingItem>
          <Divider />
          <SettingItem 
            icon={<CustomSettingsIcon size={20} />}
            title="Inscrições"
            subtitle={`${subscriptions.length} podcasts na biblioteca`}
          >
            {subscriptions.length > 0 && (
              confirming === 'subscriptions' ? (
                <div className="flex items-center gap-1 bg-bg-surface-hover rounded-lg p-1 border border-border-subtle">
                  <button onClick={handleClearSubscriptions} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded-md"><Check size={16} /></button>
                  <button onClick={() => setConfirming(null)} className="p-1.5 text-text-muted hover:bg-border-subtle rounded-md"><X size={16} /></button>
                </div>
              ) : (
                <button onClick={() => setConfirming('subscriptions')} className="text-red-500 hover:bg-red-500/10 p-2 rounded-lg transition-all">
                  <Trash2 size={20} />
                </button>
              )
            )}
          </SettingItem>
          <Divider />
          <SettingItem 
            icon={<HistoryIcon size={20} />}
            title="Histórico"
            subtitle={`${history.length} episódios registrados`}
          >
            {history.length > 0 && (
              confirming === 'history' ? (
                <div className="flex items-center gap-1 bg-bg-surface-hover rounded-lg p-1 border border-border-subtle">
                  <button onClick={handleClearHistory} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded-md"><Check size={16} /></button>
                  <button onClick={() => setConfirming(null)} className="p-1.5 text-text-muted hover:bg-border-subtle rounded-md"><X size={16} /></button>
                </div>
              ) : (
                <button onClick={() => setConfirming('history')} className="text-red-500 hover:bg-red-500/10 p-2 rounded-lg transition-all">
                  <Trash2 size={20} />
                </button>
              )
            )}
          </SettingItem>
          <Divider />
          <SettingItem 
            icon={<BarChart3 size={20} />}
            title="Estatísticas de Escuta"
            subtitle={`${formatListeningTotal(listeningStats.totalRealSeconds)} registrados`}
          >
            {(listeningStats.totalRealSeconds > 0 || listeningStats.episodesCompleted > 0) && (
              confirming === 'stats' ? (
                <div className="flex items-center gap-1 bg-bg-surface-hover rounded-lg p-1 border border-border-subtle">
                  <button onClick={handleClearStats} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded-md"><Check size={16} /></button>
                  <button onClick={() => setConfirming(null)} className="p-1.5 text-text-muted hover:bg-border-subtle rounded-md"><X size={16} /></button>
                </div>
              ) : (
                <button onClick={() => setConfirming('stats')} className="text-red-500 hover:bg-red-500/10 p-2 rounded-lg transition-all">
                  <Trash2 size={20} />
                </button>
              )
            )}
          </SettingItem>
        </Section>

        {/* Backup OPML Section */}
        <Section title="Backup e Migração (OPML)">
          <input
            ref={fileInputRef}
            type="file"
            accept=".opml,.xml,text/xml,application/xml"
            onChange={handleImportOpml}
            className="hidden"
          />
          <SettingItem
            icon={importingOpml ? <Loader2 size={20} className="animate-spin" /> : <Upload size={20} />}
            title="Importar OPML"
            subtitle={importingOpml ? "Importando feeds..." : "Restaurar inscrições de outro app"}
            onClick={() => !importingOpml && fileInputRef.current?.click()}
          >
            <span className="text-xs font-bold text-accent-main uppercase">
              {importingOpml ? 'Aguarde' : 'Escolher'}
            </span>
          </SettingItem>
          <Divider />
          <SettingItem
            icon={<Download size={20} />}
            title="Exportar OPML"
            subtitle={`Salvar ${subscriptions.length} inscrição(ões) em arquivo`}
            onClick={handleExportOpml}
          >
            <span className="text-xs font-bold text-text-muted uppercase">Baixar</span>
          </SettingItem>
        </Section>

        {/* System Section */}
        <Section title="Sistema">
          <SettingItem 
            icon={<RotateCcw size={20} />}
            title="Resetar Tudo"
            subtitle="Volta o app para o estado inicial"
            onClick={() => setConfirming('reset')}
          >
            <div />
          </SettingItem>
        </Section>

        {/* About Section */}
        <Section title="Sobre">
          <SettingItem 
            icon={<Info size={20} />}
            title="Versão"
            subtitle="Podcast App Team"
          >
            <span className="text-text-muted font-bold text-xs bg-bg-surface-hover px-2 py-1 rounded-lg">1.2.0</span>
          </SettingItem>
        </Section>
      </div>

      {/* Confirmation Dialogs */}
      <AnimatePresence>
        {confirming && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirming(null)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="relative w-full max-w-sm bg-bg-surface rounded-2xl p-6 shadow-2xl border border-border-subtle"
            >
              <div className="flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center text-red-500 mb-4">
                  <Trash2 size={24} />
                </div>
                <h3 className="text-lg font-bold text-text-main mb-2">Confirmar ação?</h3>
                <p className="text-text-muted text-sm mb-6">
                  {confirming === 'subscriptions' && 'Isso removerá todas as suas inscrições permanentemente.'}
                  {confirming === 'downloads' && 'Todos os episódios baixados serão excluídos do dispositivo.'}
                  {confirming === 'history' && 'Seu histórico de reprodução será limpo.'}
                  {confirming === 'stats' && 'Suas estatísticas de escuta serão zeradas permanentemente.'}
                  {confirming === 'images' && 'O cache de imagens será limpo.'}
                  {confirming === 'reset' && 'Isso apagará TODOS os dados do aplicativo.'}
                </p>
                <div className="grid grid-cols-2 gap-3 w-full">
                  <button 
                    onClick={() => setConfirming(null)}
                    className="py-2.5 px-4 rounded-xl bg-bg-surface-hover text-text-main font-semibold text-sm"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={async () => {
                      if (confirming === 'subscriptions') await handleClearSubscriptions();
                      if (confirming === 'downloads') await handleClearDownloads();
                      if (confirming === 'history') await handleClearHistory();
                      if (confirming === 'stats') await handleClearStats();
                      if (confirming === 'images') await handleClearImageCache();
                      if (confirming === 'reset') await handleResetAll();
                    }}
                    className="py-2.5 px-4 rounded-xl bg-red-500 text-white font-semibold text-sm"
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
