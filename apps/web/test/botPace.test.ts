import { DEFAULT_SETTINGS } from '@rota/game-engine';
import { FAST_BOT_DELAY_MS, type RoomPlayerView } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { hasFastBots } from '../src/services/botPace';

const seat = (partial: Partial<RoomPlayerView> = {}): RoomPlayerView => ({ isBot: false, playedByBot: false, ...partial }) as RoomPlayerView;
const table = (botDelayMs: typeof DEFAULT_SETTINGS.botDelayMs, ...players: RoomPlayerView[]) => ({ settings: { ...DEFAULT_SETTINGS, botDelayMs }, players });

describe('ritmo da mesa', () => {
  it('acelera com um bot de verdade ou com um que joga por quem caiu', () => {
    expect(hasFastBots(table(FAST_BOT_DELAY_MS, seat(), seat({ isBot: true })))).toBe(true);
    expect(hasFastBots(table(FAST_BOT_DELAY_MS, seat(), seat({ playedByBot: true })))).toBe(true);
  });

  it('entre pessoas, ou com bots em outro ritmo, tudo anda como sempre', () => {
    expect(hasFastBots(table(FAST_BOT_DELAY_MS, seat(), seat()))).toBe(false);
    expect(hasFastBots(table(1_000, seat(), seat({ isBot: true })))).toBe(false);
  });
});
