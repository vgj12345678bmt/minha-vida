// Ajustes › iPhone, Mac e avisos.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { clock12 } from '../../core/dates';
import { db } from '../../db/db';
import { disablePush, enablePush, getPushState, isStandalone, pushSupported, testPush } from '../../sync/push';
import { connectHere, disconnectHere, getState, getSyncStatus, startHere, subscribeSync, SYNC_URL, syncNow } from '../../sync/sync';
import { shareFile } from '../share';
import { useUI } from '../ui';

/** Muda a cada publicação: serve para conferir se os dois aparelhos estão na mesma versão. */
export const APP_VERSION = '14.3';

function useSync() { return useSyncExternalStore(subscribeSync, getSyncStatus, getSyncStatus); }

export function SyncPage() {
  const ui = useUI();
  const status = useSync();
  const [on, setOn] = useState<boolean | null>(null);
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [push, setPush] = useState<boolean>(false);
  const [hasCopy, setHasCopy] = useState(false);

  const reload = async () => {
    setOn(!!(await getState()));
    setPush(!!(await getPushState())?.on);
    setHasCopy(!!(await db.kv.get('antesDeSincronizar')));
  };
  useEffect(() => { void reload(); }, [status.kind]);

  const act = async (label: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(label); setErr(null);
    try { await fn(); if (ok) ui.toast(ok); setPw(''); } catch (e) { setErr(e instanceof Error ? e.message : 'Não deu certo'); }
    setBusy(null);
    void reload();
  };

  if (!SYNC_URL) {
    return (
      <div className="stack">
        <div className="card">
          <b>Usar no iPhone e no Mac</b>
          <div className="sub" style={{ marginTop: 6 }}>Quase pronto. Falta ligar a sua conta gratuita da Cloudflare. Assim que ela estiver ligada, aparece aqui o botão para começar.</div>
        </div>
      </div>
    );
  }
  if (on === null) return null;

  const pwOk = pw.length >= 8;
  return (
    <div className="stack">
      <div className="card">
        <b>Usar no iPhone e no Mac</b>
        {!on ? (
          <>
            <div className="sub" style={{ marginTop: 6 }}>Seus dados saem do aparelho trancados com uma senha que só você sabe. Ninguém mais consegue abrir. Se esquecer a senha, ela não tem como ser recuperada, mas o que está neste aparelho continua aqui.</div>
            <label className="field" style={{ marginTop: 12 }}>
              <span>Senha (8 letras ou mais)</span>
              <input type={show ? 'text' : 'password'} value={pw} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" onChange={(e) => setPw(e.target.value)} aria-label="Senha da sincronização" />
            </label>
            <button className="link" onClick={() => setShow(!show)}>{show ? 'Esconder a senha' : 'Mostrar a senha'}</button>
            <button className="btn primary" style={{ width: '100%', marginTop: 12 }} disabled={!pwOk || !!busy} onClick={() => act('start', () => startHere(pw), 'Pronto: este aparelho está sincronizando')}>
              {busy === 'start' ? 'Trancando e enviando…' : 'Começar neste aparelho'}
            </button>
            <div className="sub" style={{ marginTop: 4 }}>Use no iPhone, que já tem tudo. Ele envia os seus dados.</div>
            <button className="btn" style={{ width: '100%', marginTop: 12 }} disabled={!pwOk || !!busy} onClick={() => act('connect', async () => { const r = await connectHere(pw); if (r.kept) ui.toast('Guardei uma cópia do que havia aqui antes'); }, 'Pronto: tudo do outro aparelho chegou')}>
              {busy === 'connect' ? 'Baixando…' : 'Conectar este aparelho'}
            </button>
            <div className="sub" style={{ marginTop: 4 }}>Use no Mac, depois, com a mesma senha. Ele baixa tudo do iPhone.</div>
          </>
        ) : (
          <>
            <div className="sub" style={{ marginTop: 6 }}>
              {status.kind === 'syncing' ? 'Sincronizando…' : status.kind !== 'off' && status.lastAt ? `Ligado. Última sincronização às ${clock12(status.lastAt)}.` : 'Ligado.'}
            </div>
            {status.kind === 'error' && <div className="sub warn" style={{ marginTop: 4 }}>{status.message}</div>}
            <div className="sub" style={{ marginTop: 4 }}>Sincroniza sozinho quando você abre o app, alguns segundos depois de cada mudança e quando sai.</div>
            <button className="btn" style={{ width: '100%', marginTop: 10 }} disabled={status.kind === 'syncing'} onClick={() => void syncNow()}>Sincronizar agora</button>
            {hasCopy && (
              <button className="btn ghost" style={{ width: '100%', marginTop: 8 }} onClick={async () => {
                const c = (await db.kv.get('antesDeSincronizar'))?.v as { backup: unknown } | undefined;
                if (c) await shareFile(new Blob([JSON.stringify(c.backup)], { type: 'application/json' }), 'minha-vida-backup-antes-de-sincronizar.json', 'Cópia de antes de sincronizar');
              }}>Baixar a cópia de antes de conectar</button>
            )}
            <button className="link" style={{ marginTop: 8 }} onClick={() => act('off', async () => { await disablePush(); await disconnectHere(); }, 'Desligado neste aparelho. Seus dados continuam aqui.')}>Desligar neste aparelho</button>
          </>
        )}
        {err && <div className="sub warn" style={{ marginTop: 8 }}>{err}</div>}
      </div>

      <div className="sub" style={{ textAlign: 'center' }}>
        Farol versão {APP_VERSION} · fuso deste aparelho: {Intl.DateTimeFormat().resolvedOptions().timeZone} ({clock12(Date.now())})
      </div>

      <div className="card">
        <b>Avisos com o app fechado</b>
        <div className="sub" style={{ marginTop: 6 }}>10 min antes de cada coisa do dia, 45 min antes de dormir, na hora em que era para terminar uma atividade e quando passar 15 min sem começar nada.</div>
        {!on ? (
          <div className="sub" style={{ marginTop: 8 }}>Primeiro ligue "Usar no iPhone e no Mac", acima.</div>
        ) : !pushSupported() || !isStandalone() ? (
          <div className="sub" style={{ marginTop: 8 }}>Abra o Farol pelo ícone da Tela de Início para ligar os avisos.</div>
        ) : !push ? (
          <button className="btn primary" style={{ width: '100%', marginTop: 10 }} disabled={!!busy} onClick={() => act('push', enablePush, 'Avisos ligados')}>{busy === 'push' ? 'Ligando…' : 'Ligar avisos neste aparelho'}</button>
        ) : (
          <>
            <div className="sub" style={{ marginTop: 8 }}>Ligados neste aparelho. O texto dos avisos fica guardado na sua conta para poder ser mandado na hora.</div>
            <button className="btn" style={{ width: '100%', marginTop: 10 }} disabled={!!busy} onClick={() => act('test', testPush, 'Aviso de teste chega em uns 20 segundos. Pode fechar o app.')}>Mandar um aviso de teste</button>
            <button className="link" style={{ marginTop: 8 }} onClick={() => act('pushoff', disablePush, 'Avisos desligados neste aparelho')}>Desligar avisos</button>
          </>
        )}
      </div>
    </div>
  );
}
