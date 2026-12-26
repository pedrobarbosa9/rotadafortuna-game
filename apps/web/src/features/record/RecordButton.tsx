import { formatMoney, formatMoneyShort } from '@rota/shared';
import { Lock, Trophy } from 'lucide-react';
import { useState } from 'react';
import { ConfirmTap } from '../../components/ConfirmTap';
import { Modal } from '../../components/Modal';
import { ACHIEVEMENTS } from './achievements';
import { clearRecord, readRecord, type PlayRecord } from './record';

const MATCHES_SHOWN = 5;
const DAY = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });

/** Só existe depois da primeira partida: antes dela não há o que mostrar a quem acabou de chegar. */
export function RecordButton({ className }: { className: string }) {
  const [record, setRecord] = useState(readRecord);
  const [isOpen, setIsOpen] = useState(false);
  if (record.games === 0) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setIsOpen(true)}>
        <Trophy className="size-4" aria-hidden="true" />
        Minhas partidas
      </button>
      {isOpen && (
        <RecordModal
          record={record}
          onClose={() => setIsOpen(false)}
          onClear={() => {
            clearRecord();
            setIsOpen(false);
            setRecord(readRecord());
          }}
        />
      )}
    </>
  );
}

function RecordModal({ record, onClose, onClear }: { record: PlayRecord; onClose: () => void; onClear: () => void }) {
  const facts = [
    ['Partidas', String(record.games)],
    ['Vitórias', String(record.wins)],
    ['Maior patrimônio', formatMoney(record.bestWorth)],
  ];
  const done = ACHIEVEMENTS.filter(({ id }) => record.achievements.includes(id));
  return (
    <Modal title="Minhas partidas" onClose={onClose} width="34rem">
      <div className="px-5 pt-3 pb-6">
        <dl className="grid grid-cols-[auto_auto_1fr] gap-x-6">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-tinta-media">{label}</dt>
              <dd className="dinheiro text-xl leading-tight">{value}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mt-5 border-t-2 border-tinta pt-3 font-extrabold">
          Conquistas: {done.length} de {ACHIEVEMENTS.length}
        </h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {ACHIEVEMENTS.map((achievement) => {
            const isDone = done.includes(achievement);
            const Icon = isDone ? Trophy : Lock;
            return (
              <li
                key={achievement.id}
                data-conquista={achievement.id}
                className={`flex items-start gap-2.5 rounded-lg border-2 px-3 py-2 leading-snug ${isDone ? 'border-tinta bg-ouro/35' : 'border-papel-sombra'}`}
              >
                <Icon className={`mt-0.5 size-4 shrink-0 ${isDone ? '' : 'text-tinta-media'}`} aria-label={isDone ? 'Conquistada' : 'Falta'} role="img" />
                <span className="text-sm">
                  <span className="block font-bold">{achievement.name}</span>
                  <span className="text-tinta-media">{achievement.how}</span>
                </span>
              </li>
            );
          })}
        </ul>

        <h3 className="mt-5 border-t-2 border-tinta pt-3 font-extrabold">Últimas partidas</h3>
        <ul className="mt-1 divide-y divide-papel-sombra">
          {record.recent.slice(0, MATCHES_SHOWN).map(({ gameId, endedAt, place, players, worth }) => (
            <li key={gameId} className="flex justify-between gap-3 py-1.5">
              <span>
                <span className="font-bold">{place}º</span> de {players}
                {worth > 0 && <span className="dinheiro ml-3">{formatMoneyShort(worth)}</span>}
              </span>
              <span className="text-tinta-media">{DAY.format(endedAt)}</span>
            </li>
          ))}
        </ul>

        <p className="mt-4 mb-2 text-sm leading-snug text-tinta-media">Tudo isto fica só neste aparelho. Ninguém mais vê.</p>
        <ConfirmTap className="botao botao-papel" disabled={false} onConfirm={onClear}>
          Apagar do aparelho
        </ConfirmTap>
      </div>
    </Modal>
  );
}
