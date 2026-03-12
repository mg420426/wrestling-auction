import { loadWrestlers } from './loadWrestlers';
import { TrackSyncStubResult } from './types';

export async function fetchTrackSyncStub(): Promise<TrackSyncStubResult[]> {
  const wrestlers = await loadWrestlers();

  const candidates = wrestlers.filter(
    (w) => w.draftedBy || w.status === 'drafted'
  );

  const source = candidates.length > 0 ? candidates : wrestlers;

  return source.slice(0, 5).map((wrestler, index) => ({
    wrestlerName: wrestler.name,
    school: wrestler.school,
    weight: wrestler.weight,
    advancementPoints: 1 + (index % 2),
    bonusPoints: index % 2 === 0 ? 0.5 : 1.5,
    placementPoints: 0,
    placement: null,
    teamPointsTotal: 1 + (index % 2) + (index % 2 === 0 ? 0.5 : 1.5),
  }));
}
