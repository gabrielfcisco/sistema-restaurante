import { useEffect, useState } from 'react';
import { createApiClient } from '@restaurante/api-client';
import type { ComandasAbertasDto } from '@restaurante/contracts';
const api = createApiClient(import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:3333/api');
const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hora = (v: string) => new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export function Comandas() {
  const [dados, setDados] = useState<ComandasAbertasDto | null>(null), [erro, setErro] = useState(''), [carregando, setCarregando] = useState(true), [atualizado, setAtualizado] = useState('');
  async function carregar() { try { const r = await api.comandasAbertas(); setDados(r); setErro(''); setAtualizado(new Date().toLocaleTimeString('pt-BR')); } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível atualizar as comandas.'); } finally { setCarregando(false); } }
  useEffect(() => { void carregar(); const timer = setInterval(() => void carregar(), 5000); return () => clearInterval(timer); }, []);
  return <>
    <div className="page-heading"><div><p className="eyebrow">Operação</p><h2>Comandas abertas</h2><p>Acompanhamento automático das comandas ativas e do consumo confirmado.</p></div><button className="acao acao-secundaria" onClick={() => void carregar()}>Atualizar agora</button></div>
    {erro && <p className="admin-message" role="alert">Falha ao atualizar: {erro}</p>}{carregando && <p role="status">Carregando comandas…</p>}
    {dados && <><section className="summary-grid" aria-label="Resumo das comandas"><article className="summary-card"><span>Comandas abertas</span><strong>{dados.totalComandas}</strong></article><article className="summary-card"><span>Mesas ocupadas</span><strong>{dados.mesasOcupadas}</strong><small>Mesas distintas</small></article><article className="summary-card"><span>Consumo parcial</span><strong>{moeda(dados.totalParcial)}</strong><small>Sem taxas e sem carrinhos</small></article></section>
      <section className="category-panel"><div className="panel-heading"><div><h3>Comandas ativas</h3><p>Inclui abertas, em consumo e aguardando pagamento.</p></div><span className="panel-count">Atualizado às {atualizado}</span></div>
        {!dados.comandas.length ? <p className="empty-state">Nenhuma comanda aberta no momento.</p> : <div className="category-table-wrap"><table className="category-table"><thead><tr><th>Comanda</th><th>Mesa</th><th>Abertura</th><th>Status</th><th>Consumo parcial</th></tr></thead><tbody>{dados.comandas.map(c => <tr key={c.idComanda}><td>#{c.idComanda}</td><td>{c.numeroMesa}</td><td>{hora(c.dataAbertura)}</td><td>{c.status === 'CONTA_SOLICITADA' ? 'Aguardando pagamento' : c.status === 'EM_CONSUMO' ? 'Em consumo' : 'Aberta'}</td><td>{moeda(c.totalParcial)}</td></tr>)}</tbody></table></div>}
      </section></>}
  </>;
}
