import { useEffect, useRef, useState } from 'react';
import { ApiError, createApiClient } from '@restaurante/api-client';
import { abrirConexaoMesa } from '@restaurante/api-client/instalacao';
import type { CategoriaCardapio, CategoriaDto, ExtratoComandaDto, ItemCarrinhoDto, PedidoConfirmadoDto, ProdutoResumoDto, SessaoMesaDto } from '@restaurante/contracts';
import { AppShell, Button } from '@restaurante/ui';
import { FORMAS_PAGAMENTO, type FormaPagamento } from '@restaurante/contracts';
import { browserCamera } from './platform/camera';

const api = createApiClient(import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:3333/api');
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatarMoeda = (valor: number) => moeda.format(valor);
const rotuloSetor = (setor: 'COZINHA' | 'BAR') => setor === 'COZINHA' ? 'Cozinha' : 'Bar';
const rotuloCategoria = (cat: CategoriaCardapio) => {
  switch (cat) {
    case 'PRATO': return 'Pratos';
    case 'SOBREMESA': return 'Sobremesas';
    case 'BEBIDA': return 'Bebidas';
    default: return cat;
  }
};
const rotuloStatus = (status: string) => status === 'EM_PREPARO' ? 'Em preparo' : status === 'PRONTO' ? 'Pronto' : status === 'ENTREGUE' ? 'Entregue' : 'Recebido';

function getImagemProduto(nome: string, detalhe = false): string {
  const n = nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (n.includes('file')) {
    return detalhe ? '/cardapio/file-ao-molho-detalhe.jpg' : '/cardapio/file-ao-molho.jpg';
  }
  if (n.includes('risoto')) {
    return '/cardapio/risoto-de-cogumelos.jpg';
  }
  if (n.includes('suco') || n.includes('laranja')) {
    return '/cardapio/suco-de-laranja.jpg';
  }
  if (n.includes('agua')) {
    return '/cardapio/agua-com-gas.jpg';
  }
  return '/cardapio/placeholder.svg';
}

export function TableAccess() {
  const [codigo, setCodigo] = useState('');
  const [session, setSession] = useState<SessaoMesaDto | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('Use seu cartão para identificar o atendimento.');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [offline, setOffline] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [numero, setNumero] = useState('');
  const [mesaAtual, setMesaAtual] = useState<number | null>(null);

  // Estados do Cardápio (US-07)
  const [produtos, setProdutos] = useState<ProdutoResumoDto[]>([]);
  const [categoriaFiltro, setCategoriaFiltro] = useState('');
  const [categorias, setCategorias] = useState<CategoriaDto[]>([]);

  // Estados do Detalhe do Produto (US-08)
  const [produtoDetalhe, setProdutoDetalhe] = useState<ProdutoResumoDto | null>(null);
  const [quantidadeDetalhe, setQuantidadeDetalhe] = useState(1);

  // Estados do Carrinho e Pedido (US-09, US-10, US-11)
  const [carrinho, setCarrinho] = useState<ItemCarrinhoDto[]>([]);
  const [telaMesa, setTelaMesa] = useState<'cardapio' | 'detalhe' | 'carrinho' | 'confirmar' | 'enviado' | 'chamado' | 'extrato' | 'pedir-conta' | 'conta-solicitada'>('cardapio');
  const [avisoToast, setAvisoToast] = useState<{ texto: string; linkText?: string } | null>(null);
  const [ultimoPedido, setUltimoPedido] = useState<PedidoConfirmadoDto | null>(null);
  const [historicoPedidos, setHistoricoPedidos] = useState<PedidoConfirmadoDto[]>([]);
  const [extrato, setExtrato] = useState<ExtratoComandaDto | null>(null);
  const [contaSolicitada, setContaSolicitada] = useState(false);
  const totalConfirmado = historicoPedidos.reduce((total, pedido) => total + pedido.total, 0);
  const [baseImagens, setBaseImagens] = useState(import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:3333/api');
  useEffect(() => { void window.restaurante?.painel?.().then(c => setBaseImagens(c.apiUrl)).catch(() => {}); }, []);
  const [forma, setForma] = useState<FormaPagamento>('PIX');
  const [ignorarCarrinho, setIgnorarCarrinho] = useState(false);

  const chavePedido = useRef(crypto.randomUUID());
  const video = useRef<HTMLVideoElement>(null);
  const stopCamera = useRef<(() => void) | null>(null);
  const generation = useRef(0);
  const locked = useRef(false);

  function limparEstadoCliente() {
    setProdutos([]);
    setCategoriaFiltro('');
    setCategorias([]);
    setProdutoDetalhe(null);
    setQuantidadeDetalhe(1);
    setCarrinho([]);
    setTelaMesa('cardapio');
    setAvisoToast(null);
    setUltimoPedido(null);
    setHistoricoPedidos([]);
    setExtrato(null);
    setContaSolicitada(false); setForma('PIX'); setIgnorarCarrinho(false);
    chavePedido.current = crypto.randomUUID();
  }

  function stop() {
    generation.current++;
    stopCamera.current?.();
    stopCamera.current = null;
    setScanning(false);
  }

  useEffect(() => () => {
    generation.current++;
    stopCamera.current?.();
  }, []);

  async function acessar(value: string, origem: 'manual' | 'qr' = 'manual') {
    if (locked.current) return;
    locked.current = true;
    stop();
    setBusy(true);
    setError('');
    try {
      if (origem === 'qr' && value.trim() === 'admconexao') {
        setCodigo('');
        await abrirConexaoMesa();
        return;
      }
      if (value.trim() === 'adm1234') {
        const mesa = await api.mesaDispositivo();
        setMesaAtual(mesa.numero);
        setNumero(String(mesa.numero));
        setAdmin(true);
        setCodigo('');
        setStatus('Confira e altere o número da mesa deste dispositivo.');
        return;
      }
      const s = await api.acessar(value.trim());
      limparEstadoCliente();
      setSession(s);
      setCodigo('');
      setOffline(false);
      setStatus('Atendimento identificado.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível identificar seu cartão.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function salvarMesa() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const mesa = await api.configurarDispositivo(Number(numero), 'adm1234');
      setMesaAtual(mesa.numero);
      setAdmin(false);
      setCodigo('');
      setStatus('Dispositivo configurado para a mesa ' + mesa.numero + '. Identifique o cartão do próximo cliente.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível alterar a mesa.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!session) return;
    let active = true, reading = false;
    const read = async () => {
      if (reading) return; reading = true;
      try {
        const r = await api.fechamento(session.idComanda, session.token);
        if (active && r.status === 'CONTA_SOLICITADA') { setContaSolicitada(true); setForma(r.formaPagamento ?? 'PIX'); setCarrinho([]); setTelaMesa(t => t === 'extrato' || t === 'enviado' ? t : 'conta-solicitada'); }
      } catch (e) {
        if (active && e instanceof ApiError && e.status === 401) { limparEstadoCliente(); setSession(null); setError('Atendimento encerrado. Identifique o próximo cartão.'); }
      } finally { reading = false; }
    };
    void read(); const timer = setInterval(() => void read(), 3000);
    return () => { active = false; clearInterval(timer); };
  }, [session]);

  async function solicitarFechamento() {
    if (!session || locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { await api.solicitarFechamento(session.idComanda, session.token, forma); setContaSolicitada(true); setCarrinho([]); setAvisoToast(null); setTelaMesa('conta-solicitada'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível solicitar a conta.'); }
    finally { locked.current = false; setBusy(false); }
  }

  async function iniciarCamera() {
    if (scanning || busy) return;
    setError('');
    setScanning(true);
    const current = ++generation.current;
    try {
      if (!video.current) return;
      const cancel = await browserCamera.start(video.current, code => {
        if (current === generation.current) void acessar(code, 'qr');
      });
      if (current !== generation.current) cancel();
      else stopCamera.current = cancel;
    } catch (e) {
      if (current === generation.current) {
        setScanning(false);
        setError(e instanceof Error ? e.message : 'Câmera indisponível.');
      }
    }
  }

  useEffect(() => {
    if (!session) return;
    let active = true;
    const expire = setTimeout(() => {
      limparEstadoCliente();
      setSession(null);
      setCodigo('');
      setError('Sua sessão expirou. Identifique o cartão novamente.');
    }, Math.max(0, new Date(session.expiraEm).getTime() - Date.now()));

    const loadCatalog = async () => {
      try {
        const [lista, grupos] = await Promise.all([api.produtosCardapio(session.token), api.categoriasDetalhadas(session.token)]);
        if (active) { setProdutos(lista); setCategorias(grupos); setCategoriaFiltro(atual => grupos.some(c => c.idCategoria === atual) ? atual : ''); }
      } catch {
        if (active) setError('Não foi possível atualizar o cardápio. Tentaremos novamente na próxima verificação.');
      }
    };

    const check = async () => {
      try {
        await api.sessao(session.token);
        if (active) { setOffline(false); void loadCatalog(); }
      } catch (e) {
        if (!active) return;
        if (e instanceof ApiError && e.status === 401) {
          limparEstadoCliente();
          setSession(null);
          setCodigo('');
          setError(e.message);
        } else {
          setOffline(true);
          setError('Servidor indisponível. Atendimento temporariamente bloqueado até reconectar.');
        }
      }
    };

    const timer = setInterval(() => void check(), 15000);
    void check();
    const stopAcompanhar = api.acompanharPedidosComanda(session.idComanda, session.token, {
      pedidos: lista => {
        if (!active) return;
        setHistoricoPedidos(lista);
        if (lista.length > 0) {
          setUltimoPedido(atual => (atual ? lista.find(p => p.idPedido === atual.idPedido) ?? lista[lista.length - 1] : lista[lista.length - 1]));
        }
      }
    });
    return () => {
      active = false;
      stopAcompanhar();
      clearInterval(timer);
      clearTimeout(expire);
    };
  }, [session]);

  async function sair() {
    if (!session) return;
    const token = session.token;
    stop();
    limparEstadoCliente();
    setSession(null);
    setCodigo('');
    setError('');
    setOffline(false);
    setStatus('Sessão removida deste dispositivo. Próximo cliente, identifique seu cartão.');
    try { await api.sair(token); }
    catch { setError('Dados removidos deste dispositivo. Sem conexão para revogar no servidor; a sessão expira automaticamente.'); }
  }

  // Abertura de detalhe do produto (US-08)
  async function abrirDetalhe(prod: ProdutoResumoDto) {
    if (!session) return;
    setError('');
    setQuantidadeDetalhe(1);
    setProdutoDetalhe(prod);
    setTelaMesa('detalhe');
    try {
      const atualizado = await api.detalheProduto(session.token, prod.idProduto);
      setProdutoDetalhe(atualizado);
    } catch {
      // Mantém os dados locais se a busca online falhar
    }
  }

  function fecharDetalhe() {
    setTelaMesa('cardapio');
    setProdutoDetalhe(null);
    setQuantidadeDetalhe(1);
  }

  // Manipulação do Carrinho (US-09)
  function adicionarAoCarrinho(produto: ProdutoResumoDto, qtd = 1) {
    if (contaSolicitada || !produto.disponivel || qtd < 1) return;
    setError('');
    setCarrinho(atual => {
      const existente = atual.find(i => i.idProduto === produto.idProduto);
      if (existente) {
        return atual.map(i => i.idProduto === produto.idProduto
          ? { ...i, quantidade: i.quantidade + qtd, precoUnitario: produto.preco, nome: produto.nome, setor: produto.setor }
          : i
        );
      }
      return [...atual, { idProduto: produto.idProduto, nome: produto.nome, precoUnitario: produto.preco, quantidade: qtd, setor: produto.setor }];
    });
    chavePedido.current = crypto.randomUUID();
    setAvisoToast({ texto: `${produto.nome} adicionado ao carrinho`, linkText: 'Ver carrinho →' });
  }

  function alterarQuantidadeCarrinho(idProduto: number, novaQuantidade: number) {
    setError('');
    setCarrinho(atual => {
      if (novaQuantidade <= 0) return atual.filter(i => i.idProduto !== idProduto);
      return atual.map(i => i.idProduto === idProduto ? { ...i, quantidade: novaQuantidade } : i);
    });
    chavePedido.current = crypto.randomUUID();
  }

  function abrirRevisaoPedido() {
    setError('');
    setAvisoToast(null);
    setTelaMesa('carrinho');
  }

  function iniciarConfirmacaoEnvio() {
    if (carrinho.length === 0) {
      setError('Adicione ao menos um item antes de confirmar o pedido.');
      return;
    }
    setError('');
    setTelaMesa('confirmar');
  }

  async function confirmarEnvioPedido() {
    if (!session || locked.current || contaSolicitada) return;
    if (carrinho.length === 0) {
      setError('Adicione ao menos um item antes de confirmar o pedido.');
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const pedido = await api.confirmarPedido(session.idComanda, {
        itens: carrinho.map(i => ({ idProduto: i.idProduto, quantidade: i.quantidade, observacao: i.observacao ?? null }))
      }, session.token, chavePedido.current);
      setUltimoPedido(pedido);
      setHistoricoPedidos(atual => [...atual.filter(p => p.idPedido !== pedido.idPedido), pedido]);
      setCarrinho([]);
      setAvisoToast(null);
      chavePedido.current = crypto.randomUUID();
      setTelaMesa('enviado');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível enviar o pedido.');
      if (e instanceof ApiError && e.code === 'PRODUTO_INDISPONIVEL') {
        try { setProdutos(await api.produtosCardapio(session.token)); } catch { /* Mantém lista atual */ }
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function chamarGarcom() {
    if (!session || locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { await api.chamarGarcom(session.idComanda, session.token); setTelaMesa('chamado'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível chamar o garçom. Tente novamente.'); }
    finally { locked.current = false; setBusy(false); }
  }

  async function abrirExtrato() {
    if (!session || locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { setExtrato(await api.extratoComanda(session.idComanda, session.token)); setTelaMesa('extrato'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível carregar o extrato.'); }
    finally { locked.current = false; setBusy(false); }
  }

  const totalItensCarrinho = carrinho.reduce((soma, item) => soma + item.quantidade, 0);
  const valorTotalCarrinho = Math.round(carrinho.reduce((soma, item) => soma + item.precoUnitario * item.quantidade, 0) * 100) / 100;
  const itensCozinhaResumo = carrinho.filter(i => i.setor === 'COZINHA').map(i => `${i.quantidade}× ${i.nome}`).join(', ');
  const itensBarResumo = carrinho.filter(i => i.setor === 'BAR').map(i => `${i.quantidade}× ${i.nome}`).join(', ');

  const produtosVisiveis = produtos.filter(p => !categoriaFiltro || p.categoria === categoriaFiltro);

  return (
    <AppShell title="Mesa">
      {admin ? (
        <section className="panel welcome">
          <p className="eyebrow">Configuração do dispositivo</p>
          <h1>Alterar mesa</h1>
          <p>Mesa atual: <strong>{mesaAtual}</strong>. Este número define quais comandas podem acessar este dispositivo.</p>
          {error && <p role="alert" className="notice error">{error}</p>}
          <form onSubmit={e => { e.preventDefault(); void salvarMesa(); }}>
            <label htmlFor="numero-mesa">Número da mesa</label>
            <input id="numero-mesa" type="number" min={1} max={4294967295} step={1} value={numero} onChange={e => setNumero(e.target.value)} disabled={busy} autoFocus required />
            <div className="table-actions">
              <Button disabled={busy || !/^[1-9]\d*$/.test(numero) || Number(numero) > 4294967295}>{busy ? 'Salvando…' : 'Salvar mesa'}</Button>
              <Button type="button" className="secondary" disabled={busy} onClick={() => { setAdmin(false); setError(''); setStatus('Use seu cartão para identificar o atendimento.'); }}>Cancelar</Button>
            </div>
          </form>
        </section>
      ) : session ? (
        <section className="panel welcome">
          {/* Barra de cabeçalho fixa com atalhos de Pedir conta, Chamar garçom e Carrinho */}
          <div className="mesa-topbar">
            <div>
              <p className="eyebrow">Atendimento identificado</p>
              <h1>Olá, {session.nomeCliente}.</h1>
              <p className="session-number">Mesa {String(session.numeroMesa).padStart(2, '0')} · Comanda {session.idComanda} · Cartão {session.codigoCartao}</p>
            </div>
            <div className="mesa-topbar-actions">
              <Button type="button" className="secondary" onClick={() => void abrirExtrato()} disabled={busy || offline}>Ver extrato</Button>
              <Button type="button" className="secondary" onClick={() => { setIgnorarCarrinho(false); setTelaMesa(contaSolicitada ? 'conta-solicitada' : 'pedir-conta'); }} disabled={busy || offline || (!contaSolicitada && totalConfirmado <= 0)}>{contaSolicitada ? 'Conta solicitada' : 'Pedir conta'}</Button>
              {!contaSolicitada && totalConfirmado <= 0 && <p className="muted">A conta só pode ser solicitada após confirmar um pedido com valor maior que zero.</p>}
              <Button type="button" className="secondary" onClick={() => void chamarGarcom()} disabled={busy || offline}>Chamar garçom</Button>
              <Button type="button" onClick={abrirRevisaoPedido} disabled={busy || offline || contaSolicitada}>
                🛒 Carrinho <span className="cart-badge" data-testid="cart-count">{totalItensCarrinho}</span>
              </Button>
              <Button type="button" className="secondary" onClick={() => void sair()}>Sair / trocar cliente</Button>
            </div>
          </div>

          <p role="status">{offline ? 'Aguardando conexão com o servidor.' : ''}</p>
          {error && <p role="alert" className="notice error">{error}</p>}

          {/* Toast de feedback de adição ao carrinho (US-09, Tela 8) */}
          {avisoToast && telaMesa === 'cardapio' && (
            <div className="feedback-toast" role="status">
              <span>{avisoToast.texto}</span>
              {avisoToast.linkText && (
                <button type="button" className="feedback-toast-link" onClick={abrirRevisaoPedido}>
                  {avisoToast.linkText}
                </button>
              )}
            </div>
          )}

          {/* 1. TELA DE CARDÁPIO (US-07, Tela 6) */}
          {!offline && !contaSolicitada && telaMesa === 'cardapio' && (
            <div className="menu-gateway">
              <div className="heading-row">
                <div>
                  <h2>O que você deseja?</h2>
                  <p className="muted">Mesa {String(session.numeroMesa).padStart(2, '0')} · Cartão {session.codigoCartao}</p>
                </div>
                { (historicoPedidos.length > 0 || ultimoPedido) && (
                  <Button type="button" className="secondary" onClick={() => setTelaMesa('enviado')}>
                    Acompanhar pedido ({(ultimoPedido ?? historicoPedidos[historicoPedidos.length - 1])!.idPedido})
                  </Button>
                )}
              </div>

              {/* Abas de Categorias */}
              <div className="category-tabs" role="tablist" aria-label="Categorias do cardápio">
                <button type="button" className={'category-tab' + (!categoriaFiltro ? ' active' : '')} onClick={() => setCategoriaFiltro('')}>Todos</button>
                {categorias.map(c => <button type="button" key={c.idCategoria} className={'category-tab' + (categoriaFiltro === c.idCategoria ? ' active' : '')} onClick={() => setCategoriaFiltro(c.idCategoria)}>{rotuloCategoria(c.nome)}</button>)}
              </div>

              {/* Grid de Produtos */}
              {produtosVisiveis.length === 0 ? (
                <p className="muted">Nenhum item disponível nesta categoria no momento.</p>
              ) : (
                <div className="catalog-grid">
                  {produtosVisiveis.map(produto => (
                    <article
                      key={produto.idProduto}
                      className={'product-card' + (!produto.disponivel ? ' indisponivel' : '')}
                      data-product-id={produto.idProduto}
                      onClick={() => void abrirDetalhe(produto)}
                    >
                      <div className="product-image-container">
                        <img
                          src={produto.imagemPath ? baseImagens.replace(/\/$/, '') + '/assets/' + produto.imagemPath : getImagemProduto(produto.nome)}
                          alt={produto.nome}
                          className="product-image"
                          loading="lazy"
                        />
                      </div>
                      <div className="product-card-body">
                        <div>
                          <h3>{produto.nome}</h3>
                          <p className="product-price">{formatarMoeda(produto.preco)}</p>
                          <p className="product-sector">Vai para {produto.setor === 'COZINHA' ? 'a cozinha' : 'o bar'}</p>
                          {!produto.disponivel && (
                            <span className="badge-indisponivel">Indisponível</span>
                          )}
                        </div>
                        <Button
                          type="button"
                          disabled={busy || !produto.disponivel}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (produto.disponivel) adicionarAoCarrinho(produto, 1);
                          }}
                        >
                          {produto.disponivel ? 'Adicionar' : 'Indisponível'}
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. TELA DE DETALHE DO ITEM (US-08 e US-09, Tela 7) */}
          {!offline && telaMesa === 'detalhe' && produtoDetalhe && (
            <div className="menu-gateway" data-testid="detalhe-produto">
              <div className="detail-layout">
                <div className="detail-image-container">
                  <img
                    src={produtoDetalhe.imagemPath ? baseImagens.replace(/\/$/, '') + '/assets/' + produtoDetalhe.imagemPath : getImagemProduto(produtoDetalhe.nome, true)}
                    alt={produtoDetalhe.nome}
                    className="detail-image"
                  />
                </div>
                <div className="detail-content">
                  <button type="button" className="back-link" onClick={fecharDetalhe}>
                    ← Voltar ao cardápio
                  </button>
                  <span className="detail-tag">
                    {rotuloCategoria(produtoDetalhe.nomeCategoria ?? produtoDetalhe.categoria)} · {rotuloSetor(produtoDetalhe.setor)}
                  </span>
                  <h2 className="detail-title">{produtoDetalhe.nome}</h2>
                  {produtoDetalhe.descricao && (
                    <p className="detail-description">{produtoDetalhe.descricao}</p>
                  )}
                  <p className="detail-price">{formatarMoeda(produtoDetalhe.preco)}</p>

                  {produtoDetalhe.disponivel ? (
                    <div className="detail-actions">
                      <div className="detail-stepper-row">
                        <span className="muted" style={{ marginRight: 8 }}>Quantidade:</span>
                        <div className="qty-stepper">
                          <button
                            type="button"
                            className="qty-btn"
                            aria-label="Diminuir quantidade"
                            onClick={() => setQuantidadeDetalhe(q => Math.max(1, q - 1))}
                          >
                            -
                          </button>
                          <span className="qty-value" data-testid="detalhe-qty">{quantidadeDetalhe}</span>
                          <button
                            type="button"
                            className="qty-btn"
                            aria-label="Aumentar quantidade"
                            onClick={() => setQuantidadeDetalhe(q => q + 1)}
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          adicionarAoCarrinho(produtoDetalhe, quantidadeDetalhe);
                          fecharDetalhe();
                        }}
                      >
                        🛒 Adicionar ao carrinho · {formatarMoeda(produtoDetalhe.preco * quantidadeDetalhe)}
                      </Button>
                    </div>
                  ) : (
                    <div className="detail-actions">
                      <span className="badge-indisponivel">Indisponível</span>
                      <p className="notice error">Este item não pode ser selecionado nem adicionado ao pedido no momento.</p>
                      <Button type="button" disabled>Item indisponível</Button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. TELA DE REVISÃO DO PEDIDO / CARRINHO (US-10, Tela 9) */}
          {!offline && telaMesa === 'carrinho' && (
            <div className="menu-gateway" data-testid="revisao-pedido">
              <h2>Seu carrinho</h2>
              {carrinho.length === 0 ? (
                <div>
                  <p className="muted">Seu carrinho está vazio. Adicione itens do cardápio antes de confirmar o pedido.</p>
                  <div className="table-actions">
                    <Button type="button" disabled>Pedir</Button>
                    <Button type="button" className="secondary" onClick={() => setTelaMesa(contaSolicitada ? 'conta-solicitada' : 'cardapio')}>Continuar escolhendo</Button>
                  </div>
                </div>
              ) : (
                <div className="cart-layout">
                  <div className="cart-list">
                    {carrinho.map(item => {
                      const subtotalItem = Math.round(item.precoUnitario * item.quantidade * 100) / 100;
                      return (
                        <article key={item.idProduto} className="cart-item-card" data-cart-product-id={item.idProduto}>
                          <div className="cart-item-header">
                            <div>
                              <h3>{item.quantidade}× {item.nome}</h3>
                              <p className="cart-item-meta">{formatarMoeda(item.precoUnitario)} cada · {rotuloSetor(item.setor)}</p>
                            </div>
                            <button type="button" className="remove-link" onClick={() => alterarQuantidadeCarrinho(item.idProduto, 0)}>Remover</button>
                          </div>
                          <div className="cart-item-controls">
                            <div className="qty-stepper">
                              <button type="button" className="qty-btn" aria-label={'Diminuir quantidade de ' + item.nome} onClick={() => alterarQuantidadeCarrinho(item.idProduto, item.quantidade - 1)}>-</button>
                              <span className="qty-value" data-testid={'qty-' + item.idProduto}>{item.quantidade}</span>
                              <button type="button" className="qty-btn" aria-label={'Aumentar quantidade de ' + item.nome} onClick={() => alterarQuantidadeCarrinho(item.idProduto, item.quantidade + 1)}>+</button>
                            </div>
                            <p className="cart-item-subtotal" data-testid={'subtotal-' + item.idProduto}>{formatarMoeda(subtotalItem)}</p>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  <aside className="cart-summary-card">
                    <h3>Resumo</h3>
                    <p className="muted">{totalItensCarrinho} {totalItensCarrinho === 1 ? 'item' : 'itens'}</p>
                    <hr />
                    <p className="muted" style={{ margin: 0 }}>Total</p>
                    <p className="cart-total-value" data-testid="cart-total">{formatarMoeda(valorTotalCarrinho)}</p>
                    <Button type="button" disabled={busy || carrinho.length === 0} onClick={iniciarConfirmacaoEnvio}>Pedir</Button>
                    <Button type="button" className="secondary" disabled={busy} onClick={() => setTelaMesa(contaSolicitada ? 'conta-solicitada' : 'cardapio')}>Continuar escolhendo</Button>
                  </aside>
                </div>
              )}
            </div>
          )}

          {/* 4. CONFIRMAÇÃO DE ENVIO DO PEDIDO (US-11, Tela 10) */}
          {!offline && telaMesa === 'confirmar' && (
            <div className="confirm-modal-card" data-testid="confirmacao-pedido">
              <span className="confirm-badge">Confirmação</span>
              <h2>Enviar este pedido?</h2>
              <p>
                {totalItensCarrinho} {totalItensCarrinho === 1 ? 'item' : 'itens'}
                {itensCozinhaResumo ? ` · Cozinha: ${itensCozinhaResumo}` : ''}
                {itensBarResumo ? ` · Bar: ${itensBarResumo}` : ''}
                {` · Total ${formatarMoeda(valorTotalCarrinho)}`}
              </p>
              <div className="table-actions">
                <Button type="button" className="secondary" disabled={busy} onClick={() => setTelaMesa('carrinho')}>Voltar</Button>
                <Button type="button" disabled={busy || carrinho.length === 0} onClick={() => void confirmarEnvioPedido()}>{busy ? 'Enviando…' : 'Confirmar envio'}</Button>
              </div>
            </div>
          )}

          {/* 5. PEDIDO ENVIADO E HISTÓRICO / ACOMPANHAMENTO (US-16, Tela 11) */}
          {!offline && telaMesa === 'enviado' && (ultimoPedido || historicoPedidos.length > 0) && (() => {
            const pedidosExibidos = historicoPedidos.length > 0 ? historicoPedidos : (ultimoPedido ? [ultimoPedido] : []);
            const pedidoPrincipal = pedidosExibidos[pedidosExibidos.length - 1]!;
            const todosItens = pedidosExibidos.flatMap(p => p.itens.map(item => ({ ...item, idPedido: p.idPedido, dataHora: p.dataHora })));
            return (
              <div className="menu-gateway" data-testid="pedido-enviado">
                <span className="confirm-badge success">Pedido enviado</span>
                <h2>Pedido {pedidoPrincipal.idPedido}</h2>
                <p className="muted">Mesa {String(pedidoPrincipal.numeroMesa).padStart(2, '0')} · Cartão {session.codigoCartao} · {carrinho.length === 0 ? 'carrinho vazio' : `${totalItensCarrinho} no carrinho`}</p>
                <div className="cart-layout">
                  <div className="cart-list">
                    {todosItens.map(item => (
                      <article key={item.idItem} className="cart-item-card" data-item-id={item.idItem}>
                        <h3>{item.quantidade}× {item.nomeProduto}</h3>
                        <p className="cart-item-meta">
                          {rotuloSetor(item.setor)} · {formatarMoeda(item.subtotal)}
                          {pedidosExibidos.length > 1 ? ` · Pedido ${item.idPedido}` : ''}
                        </p>
                        <span className={'order-item-badge ' + item.status.toLowerCase()} data-testid={'status-item-' + item.idItem}>{rotuloStatus(item.status)}</span>
                      </article>
                    ))}
                  </div>
                  <aside className="cart-summary-card">
                    <h3>Histórico do pedido</h3>
                    {pedidosExibidos.map(p => (
                      <div key={p.idPedido} style={{ marginBottom: 8 }}>
                        <p className="muted" style={{ margin: '2px 0' }}>
                          {new Date(p.dataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · Pedido {p.idPedido} ({rotuloStatus(p.status).toLowerCase()})
                        </p>
                        {p.itens.map(item => (
                          <p key={item.idItem} className="muted" style={{ margin: '2px 0', fontSize: '0.8rem' }}>
                            • {item.nomeProduto}: {rotuloStatus(item.status).toLowerCase()}
                          </p>
                        ))}
                      </div>
                    ))}
                    <Button type="button" className="secondary" onClick={() => setTelaMesa(contaSolicitada ? 'conta-solicitada' : 'cardapio')}>Voltar ao cardápio</Button>
                    <Button type="button" onClick={() => void api.pedidosComanda(session.idComanda, session.token).then(lista => {
                      setHistoricoPedidos(lista);
                      if (lista.length > 0) setUltimoPedido(lista[lista.length - 1]);
                    }).catch(() => {})}>Acompanhar pedido</Button>
                  </aside>
                </div>
              </div>
            );
          })()}

          {/* 6. CHAMAR GARÇOM (Tela 12) */}
          {!offline && telaMesa === 'chamado' && (
            <div className="confirm-modal-card" data-testid="garcom-chamado">
              <span className="confirm-badge success">Chamado enviado</span>
              <h2>Garçom chamado. Aguarde o atendimento.</h2>
              <p>O chamado foi vinculado à mesa {String(session.numeroMesa).padStart(2, '0')}. Um atendente virá até você.</p>
              <div className="table-actions">
                <Button type="button" onClick={() => setTelaMesa(contaSolicitada ? 'conta-solicitada' : 'cardapio')}>Voltar ao cardápio</Button>
              </div>
            </div>
          )}

          {!offline && telaMesa === 'extrato' && extrato && (
            <div className="menu-gateway" data-testid="extrato-comanda">
              <span className="confirm-badge">Extrato da comanda</span>
              <h2>Comanda {extrato.idComanda}</h2>
              {extrato.itens.length === 0 ? <p className="muted">Ainda não há pedidos confirmados nesta comanda.</p> :
                <div className="cart-list">{extrato.itens.map(item => <article className="cart-item-card" key={item.idItem}>
                  <h3>{item.quantidade}× {item.nomeProduto}</h3>
                  <p className="cart-item-meta">{formatarMoeda(item.precoUnitario)} cada · {rotuloStatus(item.status)} · Pedido {item.idPedido}</p>
                  <p className="cart-item-subtotal">{formatarMoeda(item.subtotal)}</p>
                </article>)}</div>}
              <aside className="cart-summary-card"><h3>Total</h3><p className="cart-total-value" data-testid="extrato-total">{formatarMoeda(extrato.total)}</p></aside>
              <Button type="button" className="secondary" onClick={() => setTelaMesa(contaSolicitada ? 'conta-solicitada' : 'cardapio')}>Voltar ao cardápio</Button>
            </div>
          )}

          {/* 7. PEDIR CONTA (Telas 13, 14, 15) */}
          {!offline && telaMesa === 'pedir-conta' && (
            <div className="confirm-modal-card" data-testid="solicitar-fechamento">
              {carrinho.length > 0 && !ignorarCarrinho ? (
                <>
                  <span className="confirm-badge" style={{ background: '#fef3c7', color: '#92400e' }}>Atenção</span>
                  <h2>Itens no carrinho não entram na conta</h2>
                  <p>Remova ou envie os itens pendentes antes de solicitar a conta. O consumo confirmado da comanda {session.idComanda} será encerrado.</p>
                  <div className="table-actions">
                    <Button type="button" className="secondary" onClick={abrirRevisaoPedido}>Ver carrinho</Button>
                    <Button type="button" onClick={() => setIgnorarCarrinho(true)}>Continuar mesmo assim</Button>
                  </div>
                </>
              ) : (
                <>
                  <span className="confirm-badge">Consumo confirmado</span>
                  <h2>Solicitar fechamento da comanda?</h2>
                  <p>Mesa {String(session.numeroMesa).padStart(2, '0')} · Cartão {session.codigoCartao}. Após confirmar, novas compras serão bloqueadas.</p>
                  <label htmlFor="forma-conta">Forma de pagamento</label><select id="forma-conta" disabled={busy} value={forma} onChange={e => setForma(e.target.value as FormaPagamento)}>{Object.entries(FORMAS_PAGAMENTO).map(([v, label]) => <option value={v} key={v}>{label}</option>)}</select>
                  <div className="table-actions">
                    <Button type="button" className="secondary" onClick={() => setTelaMesa(contaSolicitada ? 'conta-solicitada' : 'cardapio')}>Cancelar</Button>
                    <Button type="button" disabled={busy || offline || totalConfirmado <= 0} onClick={() => void solicitarFechamento()}>{busy ? 'Solicitando…' : 'Solicitar fechamento'}</Button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 8. CONTA SOLICITADA (Tela 15) */}
          {!offline && telaMesa === 'conta-solicitada' && (
            <div className="confirm-modal-card" data-testid="conta-solicitada">
              <span className="confirm-badge" style={{ background: '#fef3c7', color: '#92400e' }}>Aguardando pagamento</span>
              <h2>Conta solicitada — aguardando pagamento</h2>
              <p>Forma informada: {FORMAS_PAGAMENTO[forma]}. Aguarde o atendimento.</p>
              <p>Novas compras e pedidos estão bloqueados. Após o pagamento e a devolução, o cartão {session.codigoCartao} será liberado para outro atendimento, mantendo separados os dados e pedidos anteriores.</p>
              <div className="table-actions">
                <Button type="button" className="secondary" disabled={busy} onClick={() => void abrirExtrato()}>Conferir extrato</Button>
                <Button type="button" className="secondary" onClick={() => setTelaMesa('enviado')}>Acompanhar pedidos</Button>
                <Button type="button" className="secondary" onClick={() => void sair()}>Concluir e sair do dispositivo</Button>
              </div>
            </div>
          )}

          <p className="muted">Sair remove seu acesso do dispositivo e mantém a comanda aberta.</p>
        </section>
      ) : (
        <div className="access-layout">
          <div>
            <p className="eyebrow">Boas-vindas à mesa</p>
            <h1>Seu cartão.<br />Seu atendimento.</h1>
            <p>Escaneie o QR Code do cartão entregue pela recepção ou informe o código impresso.</p>
            <div className="steps">
              <p><strong>1.</strong> Receba seu cartão na recepção.</p>
              <p><strong>2.</strong> Identifique-o neste dispositivo.</p>
              <p><strong>3.</strong> Confira sua comanda e sua mesa.</p>
            </div>
          </div>

          <section className="panel">
            <h2>Identificar comanda</h2>
            <p role="status">{status}</p>
            {error && <p role="alert" className="notice error">{error}</p>}
            <video
              ref={video}
              muted
              playsInline
              className={'camera-preview' + (!scanning ? ' hidden' : '')}
              aria-label="Prévia da câmera para leitura do QR Code"
            />
            <Button className="wide secondary" disabled={busy} onClick={() => scanning ? stop() : void iniciarCamera()}>
              {scanning ? 'Parar câmera' : 'Escanear QR Code'}
            </Button>
            <div className="divider">ou digite o código</div>
            <form onSubmit={e => { e.preventDefault(); void acessar(codigo); }}>
              <label htmlFor="codigo">Código do cartão</label>
              <input
                id="codigo"
                autoComplete="off"
                inputMode="numeric"
                value={codigo}
                onChange={e => setCodigo(e.target.value.replace(/\D/g, ''))}
                maxLength={5}
                disabled={busy}
                placeholder="Código de 5 dígitos"
                required
              />
              <Button className="wide" disabled={busy || !/^[0-9]{5}$/.test(codigo)}>
                {busy ? 'Validando…' : 'Acessar atendimento'}
              </Button>
            </form>
            <p className="muted">O cartão deve estar vinculado à mesa deste dispositivo. Se precisar de ajuda, procure a recepção.</p>
          </section>
        </div>
      )}
    </AppShell>
  );
}
