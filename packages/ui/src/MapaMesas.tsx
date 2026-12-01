import type { MesaDto } from '@restaurante/contracts';

export const estadosMesa = { LIVRE: 'Livre', OCUPADA: 'Ocupada', RESERVADA: 'Reservada', MANUTENCAO: 'Manutenção' };
export function MapaMesas({ mesas, selecionada, onSelect, disabled = false, bloquearManutencao = false }: {
  mesas: MesaDto[]; selecionada?: number; onSelect: (mesa: MesaDto) => void; disabled?: boolean; bloquearManutencao?: boolean;
}) {
  return <div className="mapa-mesas">
    <div className="legend">{Object.entries(estadosMesa).map(([estado, nome]) => <span key={estado}><i className={'dot ' + estado.toLowerCase()} />{nome}</span>)}</div>
    <div className="table-grid">{mesas.map(m => <button type="button" key={m.idMesa} className={'table-card ' + m.status.toLowerCase() + (selecionada === m.idMesa ? ' selected' : '')} aria-label={'Mesa ' + m.numero + ', ' + estadosMesa[m.status] + ', ' + m.comandasAtivas + ' comandas ativas'} aria-pressed={selecionada === m.idMesa} disabled={disabled || (bloquearManutencao && m.status === 'MANUTENCAO')} onClick={() => onSelect(m)}>
      <span className="table-drawing"><span className="chair top" aria-hidden="true" /><span className="chair right" aria-hidden="true" /><span className="chair bottom" aria-hidden="true" /><span className="chair left" aria-hidden="true" /><span className="table-top"><span className="table-number">{String(m.numero).padStart(2, '0')}</span><span className="table-status">{estadosMesa[m.status]}</span></span></span><small>{m.comandasAtivas} {m.comandasAtivas === 1 ? 'comanda ativa' : 'comandas ativas'}</small>
    </button>)}</div>
  </div>;
}
