import { useEffect, useRef, useState } from 'react';
import type { MesaDto } from '@restaurante/contracts';
import { createApiClient } from '@restaurante/api-client';
import { MapaMesas, estadosMesa } from '@restaurante/ui';
import '@restaurante/ui/mesas.css';

const api = createApiClient(import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:3333/api');
export function Mesas() {
  const [mesas, setMesas] = useState<MesaDto[]>([]), [selecionada, setSelecionada] = useState<number>();
  const [carregando, setCarregando] = useState(true), [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState(''), [mensagem, setMensagem] = useState('');
  const [form, setForm] = useState<{ id?: number; numero: string } | null>(null);
  const [excluir, setExcluir] = useState(false);
  const versao = useRef(0), lock = useRef(false);
  const mesa = mesas.find(m => m.idMesa === selecionada);
  const bloqueada = !!mesa?.comandasAtivas;
  async function carregar() {
    const atual = ++versao.current;
    try { const dados = await api.mesasGestao(); if (atual === versao.current) { setMesas(dados); setErro(''); } }
    catch (e) { if (atual === versao.current) setErro(e instanceof Error ? e.message : 'Não foi possível carregar mesas.'); }
    finally { if (atual === versao.current) setCarregando(false); }
  }
  useEffect(() => {
    void carregar(); const timer = setInterval(() => { if (!lock.current) void carregar(); }, 5000);
    return () => { clearInterval(timer); versao.current++; };
  }, []);
  async function agir(run: () => Promise<unknown>, sucesso: string) {
    if (lock.current) return;
    lock.current = true; versao.current++; setOcupado(true); setErro(''); setMensagem('');
    try { await run(); setForm(null); setExcluir(false); setMensagem(sucesso); await carregar(); }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar a mesa.'); }
    finally { lock.current = false; setOcupado(false); }
  }
  function selecionar(m: MesaDto) { setSelecionada(m.idMesa); setForm(null); setExcluir(false); setMensagem(''); }
  return <>
    <div className="page-heading"><div><p className="eyebrow">Salão</p><h2>Mesas</h2><p>Organize a numeração e a disponibilidade das mesas.</p></div><button className="acao" disabled={ocupado} onClick={() => { setForm({ numero: '' }); setExcluir(false); setMensagem(''); }}>Nova mesa</button></div>
    {erro && <p className="admin-message" role="alert">{erro}</p>}{mensagem && <p className="admin-message" role="status">{mensagem}</p>}
    <section className="category-panel mesas-panel"><div className="panel-heading"><div><h3>Mapa de mesas</h3><p>Selecione uma mesa para gerenciar. Atualização a cada 5 segundos.</p></div><button className="acao acao-secundaria" disabled={ocupado} onClick={() => void carregar()}>Atualizar mapa</button></div>
      {carregando ? <p role="status">Carregando mesas…</p> : <MapaMesas mesas={mesas} selecionada={selecionada} onSelect={selecionar} disabled={ocupado} />}
      {!carregando && !erro && !mesas.length && <p>Nenhuma mesa cadastrada. Use Nova mesa para começar.</p>}
    </section>
    {mesa && <section className="category-panel mesa-edicao"><h3>Mesa {mesa.numero} — {estadosMesa[mesa.status]}</h3><p>{mesa.comandasAtivas} {mesa.comandasAtivas === 1 ? 'comanda aberta' : 'comandas abertas'}.</p>
      {bloqueada && <p className="admin-message">Finalize os atendimentos para alterar o número, colocar em manutenção ou excluir esta mesa.</p>}
      <div className="mesa-acoes"><button className="acao acao-secundaria" disabled={ocupado || bloqueada} onClick={() => { setForm({ id: mesa.idMesa, numero: String(mesa.numero) }); setExcluir(false); }}>Editar número</button><button className="acao acao-secundaria" disabled={ocupado || bloqueada} onClick={() => void agir(() => api.alterarMesa(mesa.idMesa, { manutencao: mesa.status !== 'MANUTENCAO' }), mesa.status === 'MANUTENCAO' ? 'Mesa disponível novamente.' : 'Mesa colocada em manutenção.')}>{mesa.status === 'MANUTENCAO' ? 'Retirar da manutenção' : 'Colocar em manutenção'}</button><button className="acao acao-perigo" disabled={ocupado || bloqueada} onClick={() => { setExcluir(true); setForm(null); }}>Excluir mesa</button></div>
      {excluir && <div className="delete-confirmation" role="group" aria-label="Confirmar exclusão da mesa"><h3>Excluir mesa {mesa.numero}?</h3><p>A mesa sairá dos mapas. Comandas e pagamentos anteriores serão preservados. O número continuará reservado no histórico.</p><button className="acao acao-perigo" disabled={ocupado || bloqueada} onClick={() => void agir(() => api.excluirMesa(mesa.idMesa), 'Mesa excluída. Histórico preservado.')}>Confirmar exclusão</button><button className="acao acao-secundaria" disabled={ocupado} onClick={() => setExcluir(false)}>Cancelar</button></div>}
    </section>}
    {form && <form className="category-panel category-form mesa-edicao" onSubmit={e => { e.preventDefault(); void agir(() => form.id ? api.alterarMesa(form.id, { numero: Number(form.numero) }) : api.criarMesa({ numero: Number(form.numero) }), 'Mesa salva.'); }}><h3>{form.id ? 'Editar número da mesa' : 'Nova mesa'}</h3><label htmlFor="numero-mesa">Número da mesa</label><input id="numero-mesa" type="number" min="1" max="4294967295" step="1" required autoFocus value={form.numero} disabled={ocupado || (!!form.id && bloqueada)} onChange={e => setForm({ ...form, numero: e.target.value })} /><p>Use um número disponível. Não é possível inverter os números de duas mesas.</p><button className="acao" disabled={ocupado || (!!form.id && bloqueada)}>{ocupado ? 'Salvando…' : 'Salvar mesa'}</button><button type="button" className="acao acao-secundaria" disabled={ocupado} onClick={() => setForm(null)}>Cancelar</button></form>}
  </>;
}
