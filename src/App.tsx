import {
  ChangeEvent,
  CSSProperties,
  ReactNode,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { loadSettings } from './loadSettings';
import { loadOwners } from './loadOwners';
import { loadWrestlers } from './loadWrestlers';
import { calculateOwnerFinance } from './calculateOwnerFinance';
import { calculatePayouts, getDefaultPropBets } from './calculatePayouts';
import { parseWrestlerExcel } from './parseWrestlerExcel';
import { saveImportedWrestlers } from './saveImportedWrestlers';
import { saveDraftPick } from './saveDraftPick';
import { clearDraftPick } from './clearDraftPick';
import { updateOwnerPenalty } from './updateOwnerPenalty';
import { updateWrestlerScoring } from './updateWrestlerScoring';
import { updateDraftedWrestler } from './updateDraftedWrestler';
import { fetchTrackSyncStub } from './trackSyncStub';
import {
  applySingleTrackSyncRow,
  applyTrackSyncResults,
  buildTrackSyncReviewRows,
  rematchTrackSyncRow,
  TrackSyncReviewRow,
} from './applyTrackSyncResults';
import LeaderboardDisplay from './LeaderboardDisplay';
import {
  ImportedWrestlerRow,
  Owner,
  PropBetResult,
  Settings,
  UndoStackItem,
  Wrestler,
} from './types';

const WEIGHT_ORDER = [
  '125',
  '133',
  '141',
  '149',
  '157',
  '165',
  '174',
  '184',
  '197',
  'HWT',
];

type ActivityItem = {
  label: string;
  detail: string;
};

type AuctionHistoryItem = {
  id: string;
  pickNumber: number;
  wrestlerId: string;
  wrestlerName: string;
  weight: string;
  school: string;
  nominatedByOwnerId: string | null;
  nominatedByOwnerName: string;
  highestBidderId: string | null;
  highestBidderName: string;
  finalBuyerId: string | null;
  finalBuyerName: string;
  finalPrice: number;
  isDuplicateWeightPurchase: boolean;
};

function normalizeWeight(value: string | number | null | undefined) {
  if (value === null || value === undefined) return '';
  const text = String(value).trim().toUpperCase();

  if (
    text === '285' ||
    text === 'HWT' ||
    text === 'HWY' ||
    text === 'HEAVYWEIGHT'
  ) {
    return 'HWT';
  }

  return text;
}

function getNextSnakeOwner(params: {
  currentOwnerId: string | null;
  direction: 1 | -1;
  baseOrderIds: string[];
  activeOwnerIds: string[];
}) {
  const { currentOwnerId, direction, baseOrderIds, activeOwnerIds } = params;

  if (activeOwnerIds.length === 0) {
    return { nextOwnerId: null, nextDirection: 1 as 1 | -1 };
  }

  if (activeOwnerIds.length === 1) {
    return { nextOwnerId: activeOwnerIds[0], nextDirection: direction };
  }

  let currentIndex = baseOrderIds.indexOf(currentOwnerId || '');
  if (currentIndex < 0) currentIndex = 0;

  let workingIndex = currentIndex;
  let workingDirection: 1 | -1 = direction;

  for (let i = 0; i < baseOrderIds.length * 3; i++) {
    let nextIndex = workingIndex + workingDirection;

    if (nextIndex >= baseOrderIds.length) {
      workingDirection = -1;
      nextIndex = workingIndex + workingDirection;
    } else if (nextIndex < 0) {
      workingDirection = 1;
      nextIndex = workingIndex + workingDirection;
    }

    workingIndex = nextIndex;
    const candidateOwnerId = baseOrderIds[workingIndex];

    if (activeOwnerIds.includes(candidateOwnerId)) {
      return {
        nextOwnerId: candidateOwnerId,
        nextDirection: workingDirection,
      };
    }
  }

  return {
    nextOwnerId: activeOwnerIds[0],
    nextDirection: direction,
  };
}

function buildOwnerRosterMap(owners: Owner[], wrestlers: Wrestler[]) {
  const map = new Map<
    string,
    {
      owner: Owner;
      byWeight: Record<string, Wrestler | null>;
      duplicatesByWeight: Record<string, Wrestler[]>;
    }
  >();

  owners.forEach((owner) => {
    const byWeight: Record<string, Wrestler | null> = {};
    const duplicatesByWeight: Record<string, Wrestler[]> = {};

    WEIGHT_ORDER.forEach((weight) => {
      byWeight[weight] = null;
      duplicatesByWeight[weight] = [];
    });

    wrestlers
      .filter((w) => w.draftedBy === owner.id)
      .forEach((wrestler) => {
        const normalizedWeight = normalizeWeight(wrestler.weight);

        if (!WEIGHT_ORDER.includes(normalizedWeight)) return;

        duplicatesByWeight[normalizedWeight].push(wrestler);

        if (!byWeight[normalizedWeight]) {
          byWeight[normalizedWeight] = wrestler;
        }
      });

    map.set(owner.id, { owner, byWeight, duplicatesByWeight });
  });

  return map;
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [wrestlers, setWrestlers] = useState<Wrestler[]>([]);
  const [loading, setLoading] = useState(true);

  const [displayMode, setDisplayMode] = useState(false);
  const [activityLog, setActivityLog] = useState<ActivityItem[]>([]);
  const [auctionHistory, setAuctionHistory] = useState<AuctionHistoryItem[]>(
    []
  );

  const [importRows, setImportRows] = useState<ImportedWrestlerRow[]>([]);
  const [importStatus, setImportStatus] = useState('No file loaded');

  const [draftOrderText, setDraftOrderText] = useState('');
  const [draftOrderIds, setDraftOrderIds] = useState<string[]>([]);
  const [draftStatusMessage, setDraftStatusMessage] = useState(
    'Enter owner draft order and apply it.'
  );

  const [draftDirection, setDraftDirection] = useState<1 | -1>(1);
  const [currentOwnerId, setCurrentOwnerId] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [nominatedWrestlerId, setNominatedWrestlerId] = useState<string | null>(
    null
  );
  const [nominatedByOwnerId, setNominatedByOwnerId] = useState<string | null>(
    null
  );
  const [salePrice, setSalePrice] = useState('');
  const [highestBidderId, setHighestBidderId] = useState('');
  const [finalBuyerId, setFinalBuyerId] = useState('');
  const [allowDuplicateSale, setAllowDuplicateSale] = useState(false);

  const [timerSeconds, setTimerSeconds] = useState(180);
  const [timerRunning, setTimerRunning] = useState(false);

  const [undoStack, setUndoStack] = useState<UndoStackItem[]>([]);
  const [propBets, setPropBets] = useState<PropBetResult[]>([]);

  const [scoringSearch, setScoringSearch] = useState('');
  const [selectedScoringWrestlerId, setSelectedScoringWrestlerId] = useState<
    string | null
  >(null);
  const [scoringAdvancementPoints, setScoringAdvancementPoints] = useState('0');
  const [scoringBonusPoints, setScoringBonusPoints] = useState('0');
  const [scoringPlacementPoints, setScoringPlacementPoints] = useState('0');
  const [scoringPlacement, setScoringPlacement] = useState('');

  const [trackReviewRows, setTrackReviewRows] = useState<TrackSyncReviewRow[]>(
    []
  );
  const [trackStatus, setTrackStatus] = useState('No Track sync pulled yet.');

  const [correctionSearch, setCorrectionSearch] = useState('');
  const [selectedCorrectionWrestlerId, setSelectedCorrectionWrestlerId] =
    useState<string | null>(null);
  const [correctionOwnerId, setCorrectionOwnerId] = useState('');
  const [correctionPrice, setCorrectionPrice] = useState('');

  const isViewerMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('viewer') === '1';

  const ownerFinance = calculateOwnerFinance(owners, wrestlers, settings);

  const payouts = useMemo(() => {
    return settings ? calculatePayouts(ownerFinance, settings, propBets) : [];
  }, [ownerFinance, settings, propBets]);

  const ownerFinanceMap = useMemo(
    () => new Map(ownerFinance.map((row) => [row.ownerId, row])),
    [ownerFinance]
  );

  const baseOrderIds = useMemo(() => {
    if (draftOrderIds.length > 0) return draftOrderIds;
    return owners
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((owner) => owner.id);
  }, [draftOrderIds, owners]);

  const activeDraftOrderIds = useMemo(() => {
    return baseOrderIds.filter((ownerId) => {
      const row = ownerFinanceMap.get(ownerId);
      return row ? !row.isDraftComplete : true;
    });
  }, [baseOrderIds, ownerFinanceMap]);

  const currentOwner =
    owners.find((owner) => owner.id === currentOwnerId) || null;

  const nominatedWrestler =
    wrestlers.find((wrestler) => wrestler.id === nominatedWrestlerId) || null;

  const nominatedByOwner =
    owners.find((owner) => owner.id === nominatedByOwnerId) || null;

  const highestBidder =
    owners.find((owner) => owner.id === highestBidderId) || null;

  const finalBuyer = owners.find((owner) => owner.id === finalBuyerId) || null;

  const ownerRosterMap = useMemo(() => {
    return buildOwnerRosterMap(owners, wrestlers);
  }, [owners, wrestlers]);

  const availableFinalBuyerOptions = useMemo(() => {
    const options: Owner[] = [];
    const seen = new Set<string>();

    if (nominatedByOwnerId) {
      const owner = owners.find((o) => o.id === nominatedByOwnerId);
      if (owner && !seen.has(owner.id)) {
        options.push(owner);
        seen.add(owner.id);
      }
    }

    if (highestBidderId) {
      const owner = owners.find((o) => o.id === highestBidderId);
      if (owner && !seen.has(owner.id)) {
        options.push(owner);
        seen.add(owner.id);
      }
    }

    return options;
  }, [owners, nominatedByOwnerId, highestBidderId]);

  const duplicateWeightWarning = useMemo(() => {
    if (!finalBuyerId || !nominatedWrestler) return null;

    const rosterData = ownerRosterMap.get(finalBuyerId);
    if (!rosterData) return null;

    const targetWeight = normalizeWeight(nominatedWrestler.weight);
    const existingWrestlers = rosterData.duplicatesByWeight[targetWeight] || [];

    if (existingWrestlers.length === 0) return null;

    return {
      ownerId: finalBuyerId,
      ownerName: owners.find((o) => o.id === finalBuyerId)?.name || 'Owner',
      weight: targetWeight,
      existingWrestlerName: existingWrestlers[0].name,
      existingWrestlerSchool: existingWrestlers[0].school,
      existingCount: existingWrestlers.length,
    };
  }, [finalBuyerId, nominatedWrestler, ownerRosterMap, owners]);

  const potSummary = useMemo(() => {
    const activeOwnerCount = owners.filter((owner) => owner.active).length;

    const entryAmount =
      typeof settings?.minEntry === 'number' ? settings.minEntry : 0;
    const duplicatePenaltyAmount =
      typeof settings?.duplicatePenalty === 'number'
        ? settings.duplicatePenalty
        : 0;
    const budgetCap =
      typeof settings?.budgetCap === 'number' ? settings.budgetCap : 125;

    const entryPot = activeOwnerCount * entryAmount;

    const duplicatePenaltyPot = ownerFinance.reduce((sum, row) => {
      return sum + row.duplicatePenaltyCount * duplicatePenaltyAmount;
    }, 0);

    const overspendPenaltyOwnerCount = ownerFinance.filter(
      (row) => row.auctionSpend > budgetCap
    ).length;

    const overspendPenaltyPot =
      overspendPenaltyOwnerCount * duplicatePenaltyAmount;

    const totalAuctionSpend = ownerFinance.reduce((sum, row) => {
      return sum + row.auctionSpend;
    }, 0);

    const currentTotalPool =
      entryPot + duplicatePenaltyPot + overspendPenaltyPot;

    const averageOwnerSpend =
      activeOwnerCount > 0 ? totalAuctionSpend / activeOwnerCount : 0;

    return {
      activeOwnerCount,
      entryPot,
      duplicatePenaltyPot,
      overspendPenaltyPot,
      currentTotalPool,
      totalAuctionSpend,
      averageOwnerSpend,
      overspendPenaltyOwnerCount,
    };
  }, [owners, ownerFinance, settings]);

  useEffect(() => {
    async function init() {
      try {
        const [settingsData, ownersData, wrestlersData] = await Promise.all([
          loadSettings(),
          loadOwners(),
          loadWrestlers(),
        ]);

        setSettings(settingsData);
        setOwners(ownersData);
        setWrestlers(wrestlersData);
        setPropBets(getDefaultPropBets(settingsData || ({} as Settings)));

        const defaultOrder = ownersData
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((owner) => owner.id);

        setDraftOrderIds(defaultOrder);
        setDraftOrderText(
          ownersData
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((owner) => owner.name)
            .join('\n')
        );

        setCurrentOwnerId(defaultOrder[0] || null);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    }

    init();
  }, []);

  useEffect(() => {
    if (!timerRunning || !nominatedWrestlerId) return;

    const interval = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [timerRunning, nominatedWrestlerId]);

  useEffect(() => {
    if (activeDraftOrderIds.length === 0) {
      if (currentOwnerId !== null) setCurrentOwnerId(null);
      return;
    }

    if (!currentOwnerId || !activeDraftOrderIds.includes(currentOwnerId)) {
      setCurrentOwnerId(activeDraftOrderIds[0]);
    }
  }, [activeDraftOrderIds, currentOwnerId]);

  useEffect(() => {
    if (!nominatedWrestlerId) {
      setHighestBidderId('');
      setFinalBuyerId('');
    }
  }, [nominatedWrestlerId]);

  useEffect(() => {
    setAllowDuplicateSale(false);
  }, [nominatedWrestlerId, finalBuyerId, highestBidderId, nominatedByOwnerId]);

  const correctionCandidates = useMemo(() => {
    const query = correctionSearch.trim().toLowerCase();
    const drafted = wrestlers.filter((w) => w.status === 'drafted');

    if (!query) return drafted.slice(0, 15);

    return drafted
      .filter(
        (w) =>
          w.name.toLowerCase().includes(query) ||
          w.school.toLowerCase().includes(query) ||
          String(w.weight).toLowerCase().includes(query)
      )
      .slice(0, 15);
  }, [correctionSearch, wrestlers]);

  const availableSearchResults = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const available = wrestlers.filter(
      (wrestler) => wrestler.status !== 'drafted'
    );

    if (!query) {
      return available
        .slice()
        .sort((a, b) => {
          const wa = WEIGHT_ORDER.indexOf(normalizeWeight(a.weight));
          const wb = WEIGHT_ORDER.indexOf(normalizeWeight(b.weight));
          if (wa !== wb) return wa - wb;
          return a.seed - b.seed;
        })
        .slice(0, 8);
    }

    return available
      .map((wrestler) => {
        const nameMatch = wrestler.name.toLowerCase().includes(query);
        const schoolMatch = wrestler.school.toLowerCase().includes(query);
        const weightMatch = String(wrestler.weight)
          .toLowerCase()
          .includes(query);
        const seedMatch = String(wrestler.seed).includes(query);

        let score = 0;
        if (nameMatch) score += 100;
        if (schoolMatch) score += 40;
        if (weightMatch) score += 20;
        if (seedMatch) score += 10;
        if (wrestler.name.toLowerCase().startsWith(query)) score += 50;

        return { wrestler, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.wrestler.seed - b.wrestler.seed)
      .slice(0, 8)
      .map((item) => item.wrestler);
  }, [searchTerm, wrestlers]);

  const bestAvailableWrestlers = useMemo(() => {
    return wrestlers
      .filter((w) => w.status !== 'drafted')
      .slice()
      .sort((a, b) => {
        const seedDiff = a.seed - b.seed;
        if (seedDiff !== 0) return seedDiff;

        const weightDiff =
          WEIGHT_ORDER.indexOf(normalizeWeight(a.weight)) -
          WEIGHT_ORDER.indexOf(normalizeWeight(b.weight));
        if (weightDiff !== 0) return weightDiff;

        return a.name.localeCompare(b.name);
      })
      .slice(0, 20);
  }, [wrestlers]);

  const scoringSearchResults = useMemo(() => {
    const query = scoringSearch.trim().toLowerCase();
    const drafted = wrestlers.filter((w) => w.status === 'drafted');

    if (!query) return drafted.slice(0, 12);

    return drafted
      .filter((wrestler) => {
        return (
          wrestler.name.toLowerCase().includes(query) ||
          wrestler.school.toLowerCase().includes(query) ||
          String(wrestler.weight).toLowerCase().includes(query)
        );
      })
      .slice(0, 12);
  }, [scoringSearch, wrestlers]);

  const wrestlersByWeight = useMemo(() => {
    return WEIGHT_ORDER.map((weight) => ({
      weight,
      wrestlers: wrestlers
        .filter((w) => normalizeWeight(w.weight) === weight)
        .slice()
        .sort((a, b) => a.seed - b.seed || a.name.localeCompare(b.name)),
    }));
  }, [wrestlers]);

  const currentPickNumber =
    wrestlers.filter((w) => w.status === 'drafted').length + 1;

  function pushActivity(label: string, detail: string) {
    setActivityLog((prev) => [{ label, detail }, ...prev].slice(0, 20));
  }

  async function refreshOwnersAndWrestlers() {
    const [ownersData, wrestlersData] = await Promise.all([
      loadOwners(),
      loadWrestlers(),
    ]);
    setOwners(ownersData);
    setWrestlers(wrestlersData);
    return { ownersData, wrestlersData };
  }

  async function handleExcelUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setImportStatus('Reading Excel file...');
      const rows = await parseWrestlerExcel(file);
      setImportRows(rows);
      setImportStatus(`Loaded ${rows.length} wrestler rows from Excel.`);
    } catch (error) {
      console.error(error);
      setImportStatus('Failed to read Excel file.');
    }
  }

  async function handleSaveImportedWrestlers() {
    if (importRows.length === 0) return;

    try {
      setImportStatus('Saving wrestlers to Firebase...');
      await saveImportedWrestlers(importRows);
      const refreshedWrestlers = await loadWrestlers();
      setWrestlers(refreshedWrestlers);
      setImportStatus(`Saved ${importRows.length} wrestlers to Firebase.`);
      pushActivity(
        'Import',
        `Saved ${importRows.length} wrestlers to Firebase`
      );
    } catch (error) {
      console.error(error);
      setImportStatus('Failed to save wrestlers to Firebase.');
    }
  }

  function handleApplyDraftOrder() {
    const rawNames = draftOrderText
      .split(/\n|,/)
      .map((value) => value.trim())
      .filter(Boolean);

    const matchedIds: string[] = [];
    const seen = new Set<string>();
    const unmatchedNames: string[] = [];

    rawNames.forEach((name) => {
      const lowerName = name.toLowerCase();

      const exactMatch = owners.find(
        (owner) => owner.name.trim().toLowerCase() === lowerName
      );

      const startsWithMatch = owners.find(
        (owner) =>
          !seen.has(owner.id) &&
          owner.name.trim().toLowerCase().startsWith(lowerName)
      );

      const includesMatch = owners.find(
        (owner) =>
          !seen.has(owner.id) &&
          owner.name.trim().toLowerCase().includes(lowerName)
      );

      const match = exactMatch || startsWithMatch || includesMatch;

      if (!match || seen.has(match.id)) {
        unmatchedNames.push(name);
        return;
      }

      seen.add(match.id);
      matchedIds.push(match.id);
    });

    setDraftOrderIds(matchedIds);
    setDraftDirection(1);
    setCurrentOwnerId(matchedIds[0] || null);

    if (matchedIds.length === 0) {
      setDraftStatusMessage('No owners matched from the entered draft order.');
      return;
    }

    const matchedOwnerNames = matchedIds
      .map((id) => owners.find((owner) => owner.id === id)?.name || id)
      .join(' → ');

    if (unmatchedNames.length > 0) {
      setDraftStatusMessage(
        `Draft order applied for ${
          matchedIds.length
        } owners. Unmatched: ${unmatchedNames.join(
          ', '
        )}. Applied order: ${matchedOwnerNames}`
      );
    } else {
      setDraftStatusMessage(
        `Draft order applied successfully. Applied order: ${matchedOwnerNames}`
      );
    }

    pushActivity('Draft Order', `Applied order: ${matchedOwnerNames}`);
  }

  function handleNominateWrestler(wrestlerId: string) {
    if (!currentOwnerId) return;

    setNominatedWrestlerId(wrestlerId);
    setNominatedByOwnerId(currentOwnerId);
    setHighestBidderId(currentOwnerId);
    setFinalBuyerId(currentOwnerId);
    setTimerSeconds(180);
    setTimerRunning(true);
    setSalePrice('');

    const wrestler = wrestlers.find((w) => w.id === wrestlerId);
    const owner = owners.find((o) => o.id === currentOwnerId);
    if (wrestler && owner) {
      pushActivity('Nomination', `${owner.name} nominated ${wrestler.name}`);
    }
  }

  function handleHighestBidderChange(ownerId: string) {
    setHighestBidderId(ownerId);

    if (!ownerId) {
      setFinalBuyerId(nominatedByOwnerId || '');
      return;
    }

    if (
      finalBuyerId &&
      finalBuyerId !== nominatedByOwnerId &&
      finalBuyerId !== ownerId
    ) {
      setFinalBuyerId(ownerId);
    } else if (!finalBuyerId) {
      setFinalBuyerId(ownerId);
    }
  }

  function handleClearOnClock() {
    setNominatedWrestlerId(null);
    setNominatedByOwnerId(null);
    setHighestBidderId('');
    setFinalBuyerId('');
    setAllowDuplicateSale(false);
    setTimerRunning(false);
    setTimerSeconds(180);
    setSalePrice('');
  }

  async function handleSellPick() {
    if (!settings || !nominatedWrestlerId || !nominatedByOwnerId) return;

    const price = Number(salePrice);
    if (!Number.isFinite(price) || price < settings.minBid) {
      setDraftStatusMessage(
        `Enter a valid sold price of at least $${settings.minBid}.`
      );
      return;
    }

    if (!highestBidderId) {
      setDraftStatusMessage('Select the highest bidder.');
      return;
    }

    if (!finalBuyerId) {
      setDraftStatusMessage('Select the final buyer.');
      return;
    }

    if (
      finalBuyerId !== nominatedByOwnerId &&
      finalBuyerId !== highestBidderId
    ) {
      setDraftStatusMessage(
        'Final buyer must be either the nominating owner or the highest bidder.'
      );
      return;
    }

    const isDuplicatePurchase = !!duplicateWeightWarning;

    if (isDuplicatePurchase && !allowDuplicateSale) {
      setDraftStatusMessage(
        `Duplicate weight warning: ${duplicateWeightWarning.ownerName} already has ${duplicateWeightWarning.weight}. Confirm duplicate sale before finalizing.`
      );
      return;
    }

    try {
      const soldWrestlerId = nominatedWrestlerId;
      const nominatingOwnerId = nominatedByOwnerId;
      const finalBuyerOwnerId = finalBuyerId;
      const soldWrestlerName = nominatedWrestler?.name || 'Unknown Wrestler';
      const soldWeight = normalizeWeight(nominatedWrestler?.weight);
      const soldSchool = nominatedWrestler?.school || '';
      const nominatingOwnerName = nominatedByOwner?.name || 'Unknown Owner';
      const highestBidderName = highestBidder?.name || 'Unknown Highest Bidder';
      const finalBuyerName = finalBuyer?.name || 'Unknown Final Buyer';
      const previousDirection = draftDirection;
      const pickNumber = currentPickNumber;

      await saveDraftPick(soldWrestlerId, finalBuyerOwnerId, price);

      const historyItem: AuctionHistoryItem = {
        id: `${Date.now()}-${soldWrestlerId}`,
        pickNumber,
        wrestlerId: soldWrestlerId,
        wrestlerName: soldWrestlerName,
        weight: soldWeight,
        school: soldSchool,
        nominatedByOwnerId: nominatingOwnerId,
        nominatedByOwnerName: nominatingOwnerName,
        highestBidderId: highestBidderId || null,
        highestBidderName,
        finalBuyerId: finalBuyerOwnerId,
        finalBuyerName,
        finalPrice: price,
        isDuplicateWeightPurchase: isDuplicatePurchase,
      };

      setAuctionHistory((prev) => [historyItem, ...prev]);

      const { ownersData, wrestlersData } = await refreshOwnersAndWrestlers();

      const updatedOwnerFinance = calculateOwnerFinance(
        ownersData,
        wrestlersData,
        settings
      );

      const updatedBaseOrderIds =
        draftOrderIds.length > 0
          ? draftOrderIds
          : ownersData
              .slice()
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((owner) => owner.id);

      const updatedOwnerFinanceMap = new Map(
        updatedOwnerFinance.map((row) => [row.ownerId, row])
      );

      const updatedActiveOwnerIds = updatedBaseOrderIds.filter((ownerId) => {
        const row = updatedOwnerFinanceMap.get(ownerId);
        return row ? !row.isDraftComplete : true;
      });

      const { nextOwnerId, nextDirection } = getNextSnakeOwner({
        currentOwnerId: nominatingOwnerId,
        direction: previousDirection,
        baseOrderIds: updatedBaseOrderIds,
        activeOwnerIds: updatedActiveOwnerIds,
      });

      setDraftDirection(nextDirection);
      setCurrentOwnerId(nextOwnerId);

      setUndoStack((prev) => [
        ...prev,
        {
          wrestlerId: soldWrestlerId,
          previousTurnIndex: updatedBaseOrderIds.indexOf(nominatingOwnerId),
          previousDirection: previousDirection,
        },
      ]);

      setNominatedWrestlerId(null);
      setNominatedByOwnerId(null);
      setHighestBidderId('');
      setFinalBuyerId('');
      setAllowDuplicateSale(false);
      setSearchTerm('');
      setSalePrice('');
      setTimerRunning(false);
      setTimerSeconds(180);
      setDraftStatusMessage(
        'Wrestler sold. Snake order advanced automatically.'
      );

      const decisionText =
        finalBuyerOwnerId === nominatingOwnerId
          ? `${nominatingOwnerName} kept ${soldWrestlerName} for $${price.toFixed(
              2
            )} after ${highestBidderName} won the bidding`
          : `${finalBuyerName} bought ${soldWrestlerName} for $${price.toFixed(
              2
            )} after ${nominatingOwnerName} passed`;

      pushActivity('Auction Result', decisionText);
    } catch (error) {
      console.error(error);
      setDraftStatusMessage('Failed to save draft pick.');
    }
  }

  async function handleUndoLastPick() {
    const latestUndo = undoStack[undoStack.length - 1];
    if (!latestUndo) return;

    try {
      const wrestlerToUndo = wrestlers.find(
        (w) => w.id === latestUndo.wrestlerId
      );
      const previousOwnerId = wrestlerToUndo?.draftedBy || null;

      await clearDraftPick(latestUndo.wrestlerId);
      await refreshOwnersAndWrestlers();

      setAuctionHistory((prev) =>
        prev.filter((item) => item.wrestlerId !== latestUndo.wrestlerId)
      );

      const fallbackOrder =
        draftOrderIds.length > 0
          ? draftOrderIds
          : owners
              .slice()
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((owner) => owner.id);

      setCurrentOwnerId(previousOwnerId || fallbackOrder[0] || null);
      setDraftDirection(latestUndo.previousDirection);
      setUndoStack((prev) => prev.slice(0, -1));
      setNominatedWrestlerId(null);
      setNominatedByOwnerId(null);
      setHighestBidderId('');
      setFinalBuyerId('');
      setAllowDuplicateSale(false);
      setSalePrice('');
      setTimerRunning(false);
      setTimerSeconds(180);
      setDraftStatusMessage('Last pick has been undone.');
      pushActivity('Undo', 'Last draft pick was undone');
    } catch (error) {
      console.error(error);
      setDraftStatusMessage('Failed to undo the last pick.');
    }
  }

  async function handleAdjustOwnerPenalty(ownerId: string, nextCount: number) {
    try {
      await updateOwnerPenalty(ownerId, nextCount);
      const ownersData = await loadOwners();
      setOwners(ownersData);

      const owner = owners.find((o) => o.id === ownerId);
      pushActivity(
        'Penalty',
        `${owner?.name || 'Owner'} duplicate penalties set to ${Math.max(
          0,
          nextCount
        )}`
      );
    } catch (error) {
      console.error(error);
    }
  }

  function handlePropWinnerChange(propKey: string, wrestlerId: string) {
    setPropBets((prev) =>
      prev.map((prop) =>
        prop.key === propKey
          ? { ...prop, winningWrestlerId: wrestlerId || null }
          : prop
      )
    );

    const prop = propBets.find((p) => p.key === propKey);
    const wrestler = wrestlers.find((w) => w.id === wrestlerId);
    if (prop && wrestler) {
      pushActivity('Prop Bet', `${prop.label} set to ${wrestler.name}`);
    }
  }

  function handleSelectScoringWrestler(wrestler: Wrestler) {
    setSelectedScoringWrestlerId(wrestler.id);
    setScoringAdvancementPoints(String(wrestler.advancementPoints || 0));
    setScoringBonusPoints(String(wrestler.bonusPoints || 0));
    setScoringPlacementPoints(String(wrestler.placementPoints || 0));
    setScoringPlacement(
      wrestler.placement === null ? '' : String(wrestler.placement)
    );
  }

  async function handleSaveScoring() {
    if (!selectedScoringWrestlerId) return;

    try {
      await updateWrestlerScoring(selectedScoringWrestlerId, {
        advancementPoints: Number(scoringAdvancementPoints) || 0,
        bonusPoints: Number(scoringBonusPoints) || 0,
        placementPoints: Number(scoringPlacementPoints) || 0,
        placement: scoringPlacement === '' ? null : Number(scoringPlacement),
      });

      await refreshOwnersAndWrestlers();
      setDraftStatusMessage('Scoring updated.');

      const wrestler = wrestlers.find(
        (w) => w.id === selectedScoringWrestlerId
      );
      pushActivity(
        'Scoring Update',
        `${wrestler?.name || 'Wrestler'} → A:${
          Number(scoringAdvancementPoints) || 0
        }, B:${Number(scoringBonusPoints) || 0}, P:${
          Number(scoringPlacementPoints) || 0
        }`
      );
    } catch (error) {
      console.error(error);
      setDraftStatusMessage('Failed to update scoring.');
    }
  }

  function handleSelectCorrectionWrestler(wrestler: Wrestler) {
    setSelectedCorrectionWrestlerId(wrestler.id);
    setCorrectionOwnerId(wrestler.draftedBy || '');
    setCorrectionPrice(String(wrestler.draftPrice || 0));
  }

  async function handleSaveDraftCorrection() {
    if (!selectedCorrectionWrestlerId) return;

    const price = Number(correctionPrice);
    if (!Number.isFinite(price) || price < 0) {
      setDraftStatusMessage('Enter a valid correction price.');
      return;
    }

    try {
      await updateDraftedWrestler(selectedCorrectionWrestlerId, {
        draftedBy: correctionOwnerId || null,
        draftPrice: price,
        status: correctionOwnerId ? 'drafted' : 'available',
        draftedAt: Date.now(),
      });

      await refreshOwnersAndWrestlers();
      const wrestler = wrestlers.find(
        (w) => w.id === selectedCorrectionWrestlerId
      );
      const owner = owners.find((o) => o.id === correctionOwnerId);
      pushActivity(
        'Draft Correction',
        `${wrestler?.name || 'Wrestler'} corrected to ${
          owner?.name || 'Available'
        } at $${price.toFixed(2)}`
      );
      setDraftStatusMessage('Draft correction saved.');
    } catch (error) {
      console.error(error);
      setDraftStatusMessage('Failed to save draft correction.');
    }
  }

  async function handleReopenCorrectionWrestler() {
    if (!selectedCorrectionWrestlerId) return;

    try {
      await updateDraftedWrestler(selectedCorrectionWrestlerId, {
        draftedBy: null,
        draftPrice: 0,
        status: 'available',
        draftedAt: null,
      });

      await refreshOwnersAndWrestlers();
      const wrestler = wrestlers.find(
        (w) => w.id === selectedCorrectionWrestlerId
      );
      pushActivity(
        'Reopen Wrestler',
        `${wrestler?.name || 'Wrestler'} reopened to available`
      );
      setDraftStatusMessage('Wrestler reopened.');
      setCorrectionOwnerId('');
      setCorrectionPrice('0');
    } catch (error) {
      console.error(error);
      setDraftStatusMessage('Failed to reopen wrestler.');
    }
  }

  async function handlePullTrackStub() {
    try {
      setTrackStatus('Pulling Track stub results...');
      const rows = await fetchTrackSyncStub();
      const review = buildTrackSyncReviewRows(rows, wrestlers);
      setTrackReviewRows(review);
      setTrackStatus(`Pulled ${rows.length} Track stub rows.`);
      pushActivity('Track Sync', `Pulled ${rows.length} Track stub rows`);
    } catch (error) {
      console.error(error);
      setTrackStatus('Failed to pull Track stub results.');
    }
  }

  async function handleApplyTrackUpdates() {
    try {
      setTrackStatus('Applying Track updates...');
      await applyTrackSyncResults(trackReviewRows);
      await refreshOwnersAndWrestlers();
      setTrackStatus('Track updates applied.');
      pushActivity('Track Sync', 'Applied all matched Track updates');
    } catch (error) {
      console.error(error);
      setTrackStatus('Failed to apply Track updates.');
    }
  }

  async function handleApplySingleTrackRow(row: TrackSyncReviewRow) {
    try {
      await applySingleTrackSyncRow(row);
      await refreshOwnersAndWrestlers();
      setTrackStatus(`Applied update for ${row.importRow.wrestlerName}.`);
      pushActivity('Track Row Apply', `Applied ${row.importRow.wrestlerName}`);
    } catch (error) {
      console.error(error);
      setTrackStatus('Failed to apply row update.');
    }
  }

  function handleManualRematch(rowIndex: number, wrestlerId: string) {
    setTrackReviewRows((prev) =>
      prev.map((row, index) =>
        index === rowIndex
          ? rematchTrackSyncRow(row, wrestlerId, wrestlers)
          : row
      )
    );

    const wrestler = wrestlers.find((w) => w.id === wrestlerId);
    if (wrestler) {
      pushActivity('Manual Match', `Matched Track row to ${wrestler.name}`);
    }
  }

  if (loading) {
    return (
      <CenteredShell>
        <h1 style={{ margin: 0, fontSize: 28 }}>Loading auction app...</h1>
      </CenteredShell>
    );
  }

  if (!settings) {
    return (
      <CenteredShell>
        <h1 style={{ margin: 0, fontSize: 28 }}>Settings not found</h1>
      </CenteredShell>
    );
  }

  if (displayMode || isViewerMode) {
    return (
      <LeaderboardDisplay
        payouts={payouts}
        activity={activityLog}
        onExit={() => {
          if (!isViewerMode) setDisplayMode(false);
        }}
      />
    );
  }

  return (
    <div style={pageStyle}>
      <div style={{ maxWidth: 1600, margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div />
          {!isViewerMode && (
            <ActionButton onClick={() => setDisplayMode(true)}>
              Open Display Mode
            </ActionButton>
          )}
        </div>

        <Header settings={settings} />

        {!isViewerMode && (
          <div style={threeColGrid}>
            <Card
              title="Draft Setup"
              subtitle="Owner order, snake control, and import."
            >
              <textarea
                value={draftOrderText}
                onChange={(e) => setDraftOrderText(e.target.value)}
                style={textareaStyle}
              />
              <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                <ActionButton onClick={handleApplyDraftOrder}>
                  Apply Draft Order
                </ActionButton>
              </div>
              <div style={{ marginTop: 16, fontSize: 14, color: '#6b7280' }}>
                {draftStatusMessage}
              </div>

              <div style={{ marginTop: 24 }}>
                <div style={{ fontWeight: 800, marginBottom: 10 }}>
                  Excel Import
                </div>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleExcelUpload}
                />
                <div
                  style={{ marginTop: 12, marginBottom: 12, color: '#6b7280' }}
                >
                  {importStatus}
                </div>
                <ActionButton
                  onClick={handleSaveImportedWrestlers}
                  disabled={importRows.length === 0}
                >
                  Save Imported Wrestlers
                </ActionButton>
              </div>
            </Card>

            <Card title="On The Clock" subtitle="Auction control panel.">
              <div style={{ display: 'grid', gap: 12 }}>
                <StatBox label="Current Pick" value={`#${currentPickNumber}`} />
                <StatBox
                  label="Owner On The Clock"
                  value={currentOwner?.name || '—'}
                />
                <StatBox
                  label="Timer"
                  value={formatTimer(timerSeconds)}
                  accent={timerSeconds <= 30 && !!nominatedWrestlerId}
                />
              </div>

              <div style={{ marginTop: 18 }}>
                <div style={{ fontWeight: 800, marginBottom: 8 }}>
                  Wrestler On The Clock
                </div>
                <div style={infoCard}>
                  {nominatedWrestler ? (
                    <>
                      <div style={{ fontWeight: 800, fontSize: 18 }}>
                        {nominatedWrestler.name}
                      </div>
                      <div style={{ color: '#6b7280', marginTop: 4 }}>
                        {nominatedWrestler.weight} • Seed{' '}
                        {nominatedWrestler.seed} • {nominatedWrestler.school}
                      </div>
                    </>
                  ) : (
                    <div style={{ color: '#6b7280' }}>
                      No wrestler selected.
                    </div>
                  )}
                </div>
              </div>

              <div style={{ marginTop: 16 }}>
                <label style={labelStyle}>Nominating Owner</label>
                <div style={infoMiniStyle}>{nominatedByOwner?.name || '—'}</div>
              </div>

              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Final Bid Amount</label>
                <input
                  value={salePrice}
                  onChange={(e) =>
                    setSalePrice(e.target.value.replace(/[^0-9.]/g, ''))
                  }
                  style={inputStyle}
                />
              </div>

              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Highest Bidder</label>
                <select
                  value={highestBidderId}
                  onChange={(e) => handleHighestBidderChange(e.target.value)}
                  style={inputStyle}
                >
                  <option value="">Select highest bidder</option>
                  {owners.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Final Buyer</label>
                <select
                  value={finalBuyerId}
                  onChange={(e) => setFinalBuyerId(e.target.value)}
                  style={inputStyle}
                >
                  <option value="">Select final buyer</option>
                  {availableFinalBuyerOptions.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.name}
                      {owner.id === nominatedByOwnerId
                        ? ' (Nominating Owner)'
                        : ''}
                      {owner.id === highestBidderId ? ' (Highest Bidder)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {duplicateWeightWarning && (
                <div style={duplicateWarningBoxStyle}>
                  <div style={duplicateWarningTitleStyle}>
                    Duplicate Weight Warning
                  </div>
                  <div style={duplicateWarningTextStyle}>
                    {duplicateWeightWarning.ownerName} already has a wrestler at{' '}
                    <strong>{duplicateWeightWarning.weight}</strong>:{' '}
                    <strong>
                      {duplicateWeightWarning.existingWrestlerName}
                    </strong>
                    {' • '}
                    {duplicateWeightWarning.existingWrestlerSchool}
                  </div>

                  <label style={duplicateCheckboxRowStyle}>
                    <input
                      type="checkbox"
                      checked={allowDuplicateSale}
                      onChange={(e) => setAllowDuplicateSale(e.target.checked)}
                    />
                    <span>
                      Confirm this is an intentional duplicate-weight purchase
                    </span>
                  </label>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  marginTop: 16,
                  flexWrap: 'wrap',
                }}
              >
                <ActionButton
                  onClick={handleSellPick}
                  disabled={!nominatedWrestlerId}
                >
                  Finalize Auction Result
                </ActionButton>
                <SecondaryButton onClick={handleClearOnClock}>
                  Clear On Clock
                </SecondaryButton>
                <DangerButton onClick={handleUndoLastPick}>
                  Undo Last Pick
                </DangerButton>
              </div>
            </Card>

            <Card
              title="Search Wrestlers"
              subtitle="Fast search, drafted wrestlers hidden."
            >
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={inputStyle}
                placeholder="Search wrestler..."
              />

              <div style={{ marginTop: 16, maxHeight: 420, overflow: 'auto' }}>
                {availableSearchResults.length === 0 ? (
                  <EmptyBox>No available wrestlers match your search.</EmptyBox>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {availableSearchResults.map((wrestler) => (
                      <div key={wrestler.id} style={infoCard}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 12,
                            alignItems: 'center',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 16 }}>
                              {wrestler.name}
                            </div>
                            <div style={{ color: '#6b7280', marginTop: 4 }}>
                              {wrestler.weight} • Seed {wrestler.seed} •{' '}
                              {wrestler.school}
                            </div>
                          </div>
                          <ActionButton
                            onClick={() => handleNominateWrestler(wrestler.id)}
                          >
                            Put On Clock
                          </ActionButton>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        )}

        <div style={fullWidthGrid}>
          <Card
            title="Pot / Pool Summary"
            subtitle="Live view of money in the pool based on owners, penalties, and current spend."
          >
            <div style={potSummaryGridStyle}>
              <StatBox
                label="Active Owners"
                value={String(potSummary.activeOwnerCount)}
              />
              <StatBox
                label="Entry Pot"
                value={`$${potSummary.entryPot.toFixed(2)}`}
              />
              <StatBox
                label="Duplicate Penalty Pot"
                value={`$${potSummary.duplicatePenaltyPot.toFixed(2)}`}
              />
              <StatBox
                label="Overspend Penalty Pot"
                value={`$${potSummary.overspendPenaltyPot.toFixed(2)}`}
              />
              <StatBox
                label="Current Total Pool"
                value={`$${potSummary.currentTotalPool.toFixed(2)}`}
                accent
              />
              <StatBox
                label="Total Auction Spend"
                value={`$${potSummary.totalAuctionSpend.toFixed(2)}`}
              />
              <StatBox
                label="Average Owner Spend"
                value={`$${potSummary.averageOwnerSpend.toFixed(2)}`}
              />
              <StatBox
                label="Owners Over Budget"
                value={String(potSummary.overspendPenaltyOwnerCount)}
              />
            </div>
          </Card>
        </div>

        <div style={twoColGrid}>
          <Card
            title="Best Available Wrestlers"
            subtitle="Top undrafted wrestlers sorted by seed."
          >
            <div style={{ display: 'grid', gap: 10 }}>
              {bestAvailableWrestlers.length === 0 ? (
                <EmptyBox>All wrestlers are drafted.</EmptyBox>
              ) : (
                bestAvailableWrestlers.map((wrestler) => (
                  <div key={wrestler.id} style={bestAvailableRowStyle}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 16 }}>
                        #{wrestler.seed} {wrestler.name}
                      </div>
                      <div style={{ color: '#6b7280', marginTop: 4 }}>
                        {normalizeWeight(wrestler.weight)} • {wrestler.school}
                      </div>
                    </div>

                    {!isViewerMode && (
                      <ActionButton
                        onClick={() => handleNominateWrestler(wrestler.id)}
                      >
                        Put On Clock
                      </ActionButton>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card
            title="Draft Board by Weight"
            subtitle="Green = drafted, yellow = on the clock, gray = available."
          >
            <div style={draftBoardGridCompact}>
              {wrestlersByWeight.map((group) => (
                <div key={group.weight} style={weightCardStyle}>
                  <div style={weightHeaderStyle}>{group.weight}</div>

                  <div style={{ display: 'grid', gap: 8 }}>
                    {group.wrestlers.length === 0 ? (
                      <EmptyBox>No wrestlers loaded</EmptyBox>
                    ) : (
                      group.wrestlers.map((wrestler) => {
                        const isDrafted = wrestler.status === 'drafted';
                        const isOnClock = wrestler.id === nominatedWrestlerId;
                        const ownerName =
                          owners.find((o) => o.id === wrestler.draftedBy)
                            ?.name || '';

                        return (
                          <div
                            key={wrestler.id}
                            style={{
                              ...draftBoardRowStyle,
                              background: isOnClock
                                ? '#FEF3C7'
                                : isDrafted
                                ? '#DCFCE7'
                                : '#F9FAFB',
                              borderColor: isOnClock
                                ? '#FCD34D'
                                : isDrafted
                                ? '#86EFAC'
                                : '#E5E7EB',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: 10,
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 800 }}>
                                  #{wrestler.seed} {wrestler.name}
                                </div>
                                <div
                                  style={{
                                    color: '#6b7280',
                                    marginTop: 4,
                                    fontSize: 13,
                                  }}
                                >
                                  {wrestler.school}
                                </div>
                              </div>

                              <div
                                style={{ textAlign: 'right', minWidth: 120 }}
                              >
                                {isOnClock ? (
                                  <div style={statusPillYellow}>On Clock</div>
                                ) : isDrafted ? (
                                  <div style={statusPillGreen}>Drafted</div>
                                ) : (
                                  <div style={statusPillGray}>Available</div>
                                )}
                              </div>
                            </div>

                            {(isDrafted || isOnClock) && (
                              <div
                                style={{
                                  marginTop: 8,
                                  fontSize: 13,
                                  color: '#374151',
                                }}
                              >
                                {isDrafted ? (
                                  <>
                                    Owner: <strong>{ownerName}</strong>
                                    {' • '}
                                    Price:{' '}
                                    <strong>
                                      ${wrestler.draftPrice.toFixed(2)}
                                    </strong>
                                  </>
                                ) : (
                                  <>Ready for auction decision</>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div style={fullWidthGrid}>
          <Card
            title="Auction History"
            subtitle="Running audit trail of completed auction results."
          >
            <div style={tableWrap}>
              <table style={tableStyle}>
                <thead style={{ background: '#f9fafb' }}>
                  <tr>
                    <Th>Pick</Th>
                    <Th>Wrestler</Th>
                    <Th>Weight</Th>
                    <Th>Nominated By</Th>
                    <Th>Highest Bidder</Th>
                    <Th>Final Buyer</Th>
                    <Th>Final Price</Th>
                    <Th>Duplicate</Th>
                  </tr>
                </thead>
                <tbody>
                  {auctionHistory.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={emptyTd}>
                        No auction history yet.
                      </td>
                    </tr>
                  ) : (
                    auctionHistory.map((item) => (
                      <tr key={item.id}>
                        <Td strong>#{item.pickNumber}</Td>
                        <Td strong>
                          {item.wrestlerName}
                          <div
                            style={{
                              color: '#6b7280',
                              fontWeight: 400,
                              marginTop: 4,
                            }}
                          >
                            {item.school}
                          </div>
                        </Td>
                        <Td>{item.weight}</Td>
                        <Td>{item.nominatedByOwnerName}</Td>
                        <Td>{item.highestBidderName}</Td>
                        <Td strong>{item.finalBuyerName}</Td>
                        <Td strong>${item.finalPrice.toFixed(2)}</Td>
                        <Td>
                          {item.isDuplicateWeightPurchase ? (
                            <span style={historyDuplicatePillStyle}>Yes</span>
                          ) : (
                            <span style={historyNormalPillStyle}>No</span>
                          )}
                        </Td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div style={fullWidthGrid}>
          <Card
            title="Owner Roster Snapshot"
            subtitle="See each owner’s lineup by weight, spend, and roster progress."
          >
            <div style={ownerRosterGridStyle}>
              {owners.map((owner) => {
                const finance = ownerFinance.find(
                  (row) => row.ownerId === owner.id
                );
                const rosterData = ownerRosterMap.get(owner.id);

                return (
                  <div key={owner.id} style={ownerRosterCardStyle}>
                    <div style={ownerRosterHeaderStyle}>
                      <div>
                        <div style={ownerRosterNameStyle}>{owner.name}</div>
                        <div style={ownerRosterMetaStyle}>
                          Spend: ${finance?.auctionSpend.toFixed(2) || '0.00'}
                          {' • '}
                          Dup Penalties: {finance?.duplicatePenaltyCount || 0}
                          {' • '}
                          Filled: {finance?.uniqueWeightsFilled || 0}/10
                        </div>
                      </div>

                      <div style={ownerRosterBadgeStyle}>
                        {finance?.isDraftComplete ? 'Complete' : 'Active'}
                      </div>
                    </div>

                    <div style={ownerWeightGridStyle}>
                      {WEIGHT_ORDER.map((weight) => {
                        const wrestler = rosterData?.byWeight?.[weight] || null;
                        const duplicateCount =
                          rosterData?.duplicatesByWeight?.[weight]?.length || 0;
                        const hasDuplicate = duplicateCount > 1;

                        return (
                          <div
                            key={`${owner.id}-${weight}`}
                            style={{
                              ...ownerWeightSlotStyle,
                              background: hasDuplicate
                                ? '#FEF2F2'
                                : wrestler
                                ? '#DCFCE7'
                                : '#F9FAFB',
                              borderColor: hasDuplicate
                                ? '#FCA5A5'
                                : wrestler
                                ? '#86EFAC'
                                : '#E5E7EB',
                            }}
                          >
                            <div style={ownerWeightLabelStyle}>{weight}</div>
                            <div style={ownerWeightNameStyle}>
                              {wrestler ? wrestler.name : 'Open'}
                            </div>
                            <div style={ownerWeightSubStyle}>
                              {wrestler
                                ? `${
                                    wrestler.school
                                  } • $${wrestler.draftPrice.toFixed(2)}`
                                : 'No wrestler'}
                            </div>
                            {hasDuplicate && (
                              <div style={ownerDuplicateFlagStyle}>
                                Duplicate x{duplicateCount}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        <div style={twoColGrid}>
          <Card title="Payout Dashboard" subtitle="Money-first leaderboard.">
            <div style={tableWrap}>
              <table style={tableStyle}>
                <thead style={{ background: '#f9fafb' }}>
                  <tr>
                    <Th>Owner</Th>
                    <Th>Team Payout</Th>
                    <Th>AA</Th>
                    <Th>Props</Th>
                    <Th>Total</Th>
                    <Th>Net</Th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.map((row) => (
                    <tr key={row.ownerId}>
                      <Td strong>{row.ownerName}</Td>
                      <Td>${row.projectedTeamPayout.toFixed(2)}</Td>
                      <Td>${row.aaPayout.toFixed(2)}</Td>
                      <Td>${row.propPayout.toFixed(2)}</Td>
                      <Td strong>${row.totalPayout.toFixed(2)}</Td>
                      <Td strong>
                        {row.netProfit >= 0 ? '+' : '-'}$
                        {Math.abs(row.netProfit).toFixed(2)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {!isViewerMode && (
            <Card
              title="Tournament Scoring Control"
              subtitle="Update advancement, bonus, placement points, and final placement."
            >
              <input
                value={scoringSearch}
                onChange={(e) => setScoringSearch(e.target.value)}
                style={inputStyle}
                placeholder="Search drafted wrestler..."
              />

              <div style={{ marginTop: 16, maxHeight: 220, overflow: 'auto' }}>
                {scoringSearchResults.map((wrestler) => (
                  <div
                    key={wrestler.id}
                    style={{
                      ...infoCard,
                      cursor: 'pointer',
                      background:
                        wrestler.id === selectedScoringWrestlerId
                          ? '#E0F2FE'
                          : '#F9FAFB',
                      border:
                        wrestler.id === selectedScoringWrestlerId
                          ? '1px solid #7DD3FC'
                          : '1px solid #E5E7EB',
                      marginBottom: 8,
                    }}
                    onClick={() => handleSelectScoringWrestler(wrestler)}
                  >
                    <div style={{ fontWeight: 800 }}>{wrestler.name}</div>
                    <div style={{ color: '#6b7280', marginTop: 4 }}>
                      {wrestler.weight} • {wrestler.school}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 16 }}>
                <label style={labelStyle}>Advancement Points</label>
                <input
                  value={scoringAdvancementPoints}
                  onChange={(e) =>
                    setScoringAdvancementPoints(
                      e.target.value.replace(/[^0-9.]/g, '')
                    )
                  }
                  style={inputStyle}
                />
              </div>

              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Bonus Points</label>
                <input
                  value={scoringBonusPoints}
                  onChange={(e) =>
                    setScoringBonusPoints(
                      e.target.value.replace(/[^0-9.]/g, '')
                    )
                  }
                  style={inputStyle}
                />
              </div>

              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Placement Points</label>
                <input
                  value={scoringPlacementPoints}
                  onChange={(e) =>
                    setScoringPlacementPoints(
                      e.target.value.replace(/[^0-9.]/g, '')
                    )
                  }
                  style={inputStyle}
                />
              </div>

              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Final Placement (1-8)</label>
                <input
                  value={scoringPlacement}
                  onChange={(e) =>
                    setScoringPlacement(e.target.value.replace(/[^0-9]/g, ''))
                  }
                  style={inputStyle}
                />
              </div>

              <div style={{ marginTop: 16 }}>
                <ActionButton
                  onClick={handleSaveScoring}
                  disabled={!selectedScoringWrestlerId}
                >
                  Save Scoring Update
                </ActionButton>
              </div>
            </Card>
          )}
        </div>

        {!isViewerMode && (
          <div style={twoColGrid}>
            <Card
              title="Draft Corrections Panel"
              subtitle="Fix sold price, reassign owner, or reopen a drafted wrestler."
            >
              <input
                value={correctionSearch}
                onChange={(e) => setCorrectionSearch(e.target.value)}
                style={inputStyle}
                placeholder="Search drafted wrestler to correct..."
              />

              <div style={{ marginTop: 16, maxHeight: 220, overflow: 'auto' }}>
                {correctionCandidates.map((wrestler) => (
                  <div
                    key={wrestler.id}
                    style={{
                      ...infoCard,
                      cursor: 'pointer',
                      background:
                        wrestler.id === selectedCorrectionWrestlerId
                          ? '#FEF3C7'
                          : '#F9FAFB',
                      border:
                        wrestler.id === selectedCorrectionWrestlerId
                          ? '1px solid #FCD34D'
                          : '1px solid #E5E7EB',
                      marginBottom: 8,
                    }}
                    onClick={() => handleSelectCorrectionWrestler(wrestler)}
                  >
                    <div style={{ fontWeight: 800 }}>{wrestler.name}</div>
                    <div style={{ color: '#6b7280', marginTop: 4 }}>
                      {wrestler.weight} • {wrestler.school} • $
                      {wrestler.draftPrice.toFixed(2)} •{' '}
                      {owners.find((o) => o.id === wrestler.draftedBy)?.name ||
                        'No owner'}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 16 }}>
                <label style={labelStyle}>Correct Owner</label>
                <select
                  value={correctionOwnerId}
                  onChange={(e) => setCorrectionOwnerId(e.target.value)}
                  style={inputStyle}
                >
                  <option value="">Select owner</option>
                  {owners.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Correct Sold Price</label>
                <input
                  value={correctionPrice}
                  onChange={(e) =>
                    setCorrectionPrice(e.target.value.replace(/[^0-9.]/g, ''))
                  }
                  style={inputStyle}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  marginTop: 16,
                  flexWrap: 'wrap',
                }}
              >
                <ActionButton
                  onClick={handleSaveDraftCorrection}
                  disabled={!selectedCorrectionWrestlerId}
                >
                  Save Correction
                </ActionButton>
                <DangerButton onClick={handleReopenCorrectionWrestler}>
                  Reopen Wrestler
                </DangerButton>
              </div>
            </Card>

            <Card
              title="Track Sync Staging"
              subtitle="Review before/after values, rematch rows, and apply one row or all rows."
            >
              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  marginBottom: 16,
                  flexWrap: 'wrap',
                }}
              >
                <ActionButton onClick={handlePullTrackStub}>
                  Pull Track Stub Results
                </ActionButton>
                <ActionButton
                  onClick={handleApplyTrackUpdates}
                  disabled={
                    trackReviewRows.filter((row) => row.status === 'matched')
                      .length === 0
                  }
                >
                  Apply All Matched Rows
                </ActionButton>
              </div>

              <div style={{ marginBottom: 16, color: '#6b7280' }}>
                {trackStatus}
              </div>

              <div style={tableWrap}>
                <table style={tableStyle}>
                  <thead style={{ background: '#f9fafb' }}>
                    <tr>
                      <Th>Imported</Th>
                      <Th>Current</Th>
                      <Th>Imported Scoring</Th>
                      <Th>Current Scoring</Th>
                      <Th>Match Method</Th>
                      <Th>Status</Th>
                      <Th>Manual Match</Th>
                      <Th>Apply</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {trackReviewRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={emptyTd}>
                          No Track rows loaded yet.
                        </td>
                      </tr>
                    ) : (
                      trackReviewRows.map((row, index) => (
                        <tr key={`${row.importRow.wrestlerName}-${index}`}>
                          <Td strong>
                            {row.importRow.wrestlerName}
                            <div
                              style={{
                                color: '#6b7280',
                                fontWeight: 400,
                                marginTop: 4,
                              }}
                            >
                              {row.importRow.school} • {row.importRow.weight}
                            </div>
                          </Td>

                          <Td>
                            {row.matchedWrestlerName ? (
                              <>
                                <div style={{ fontWeight: 700 }}>
                                  {row.matchedWrestlerName}
                                </div>
                                <div style={{ color: '#6b7280', marginTop: 4 }}>
                                  {row.matchedSchool} • {row.matchedWeight}
                                </div>
                              </>
                            ) : (
                              '—'
                            )}
                          </Td>

                          <Td>
                            A:{row.importRow.advancementPoints}
                            <br />
                            B:{row.importRow.bonusPoints}
                            <br />
                            P:{row.importRow.placementPoints}
                            <br />
                            Pl:{row.importRow.placement ?? '—'}
                          </Td>

                          <Td>
                            A:{row.currentAdvancementPoints}
                            <br />
                            B:{row.currentBonusPoints}
                            <br />
                            P:{row.currentPlacementPoints}
                            <br />
                            Pl:{row.currentPlacement ?? '—'}
                          </Td>

                          <Td>{row.matchMethod}</Td>

                          <Td>
                            <span
                              style={{
                                padding: '4px 10px',
                                borderRadius: 999,
                                background:
                                  row.status === 'matched'
                                    ? '#DCFCE7'
                                    : '#FEE2E2',
                                color:
                                  row.status === 'matched'
                                    ? '#166534'
                                    : '#991B1B',
                                fontWeight: 700,
                                fontSize: 12,
                              }}
                            >
                              {row.status}
                            </span>
                          </Td>

                          <Td>
                            <select
                              value={row.matchedWrestlerId || ''}
                              onChange={(e) =>
                                handleManualRematch(index, e.target.value)
                              }
                              style={{ ...inputStyle, minWidth: 220 }}
                            >
                              <option value="">Select wrestler</option>
                              {wrestlers.map((wrestler) => (
                                <option key={wrestler.id} value={wrestler.id}>
                                  {wrestler.name} • {wrestler.school} •{' '}
                                  {wrestler.weight}
                                </option>
                              ))}
                            </select>
                          </Td>

                          <Td>
                            <ActionButton
                              onClick={() => handleApplySingleTrackRow(row)}
                              disabled={row.status !== 'matched'}
                            >
                              Apply Row
                            </ActionButton>
                          </Td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        <div style={twoColGrid}>
          {!isViewerMode && (
            <Card
              title="Prop Bets"
              subtitle="Pick the winning wrestler when results are known."
            >
              <div style={{ display: 'grid', gap: 12 }}>
                {propBets.map((prop) => (
                  <div key={prop.key} style={infoCard}>
                    <div style={{ fontWeight: 800 }}>{prop.label}</div>
                    <div style={{ color: '#6b7280', marginTop: 4 }}>
                      Payout: {(prop.amount * 100).toFixed(2)}% of pot
                    </div>
                    <select
                      value={prop.winningWrestlerId || ''}
                      onChange={(e) =>
                        handlePropWinnerChange(prop.key, e.target.value)
                      }
                      style={{ ...inputStyle, marginTop: 10 }}
                    >
                      <option value="">Select winning wrestler</option>
                      {wrestlers.map((wrestler) => (
                        <option key={wrestler.id} value={wrestler.id}>
                          {wrestler.name} • {wrestler.school}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card
            title="Recent Activity Log"
            subtitle="Quick view of the most recent admin actions."
          >
            <div style={{ display: 'grid', gap: 10 }}>
              {activityLog.length === 0 ? (
                <EmptyBox>No activity yet.</EmptyBox>
              ) : (
                activityLog.slice(0, 10).map((item, index) => (
                  <div key={index} style={infoCard}>
                    <div
                      style={{
                        fontSize: 12,
                        color: '#6b7280',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        fontWeight: 700,
                      }}
                    >
                      {item.label}
                    </div>
                    <div style={{ fontWeight: 700, marginTop: 6 }}>
                      {item.detail}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function formatTimer(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function Header({ settings }: { settings: Settings }) {
  return (
    <div
      style={{
        background: '#111827',
        color: 'white',
        borderRadius: 24,
        padding: 28,
        boxShadow: '0 16px 40px rgba(0,0,0,0.18)',
        marginBottom: 24,
      }}
    >
      <div
        style={{
          fontSize: 12,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: '#cbd5e1',
          fontWeight: 700,
          marginBottom: 10,
        }}
      >
        Auction Draft Control
      </div>
      <h1 style={{ margin: 0, fontSize: 38, lineHeight: 1.05 }}>
        {settings.title}
      </h1>
      <div
        style={{
          display: 'flex',
          gap: 12,
          flexWrap: 'wrap',
          marginTop: 18,
        }}
      >
        <div style={pillStyle}>Budget Cap ${settings.budgetCap}</div>
        <div style={pillStyle}>Min Entry ${settings.minEntry}</div>
        <div style={pillStyle}>Min Bid ${settings.minBid}</div>
        <div style={pillStyle}>Penalty ${settings.duplicatePenalty}</div>
      </div>
    </div>
  );
}

function CenteredShell({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'Arial, sans-serif',
        background:
          'linear-gradient(135deg, #f3f4f6 0%, #fafaf9 50%, #e5e7eb 100%)',
      }}
    >
      <div
        style={{
          background: 'white',
          padding: 32,
          borderRadius: 20,
          boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
          textAlign: 'center',
        }}
      >
        {children}
      </div>
    </div>
  );
}

function Card({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        background: 'white',
        borderRadius: 24,
        padding: 24,
        boxShadow: '0 10px 24px rgba(0,0,0,0.06)',
        border: '1px solid #e5e7eb',
      }}
    >
      <h2 style={{ marginTop: 0, fontSize: 28 }}>{title}</h2>
      <p style={{ color: '#6b7280', marginTop: 8 }}>{subtitle}</p>
      {children}
    </div>
  );
}

function EmptyBox({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        padding: 18,
        borderRadius: 16,
        background: '#f9fafb',
        border: '1px solid #e5e7eb',
        color: '#6b7280',
      }}
    >
      {children}
    </div>
  );
}

function StatBox({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div
      style={{
        padding: 14,
        borderRadius: 16,
        background: accent ? '#FEF2F2' : '#F9FAFB',
        border: `1px solid ${accent ? '#FCA5A5' : '#E5E7EB'}`,
      }}
    >
      <div
        style={{ fontSize: 12, color: '#6b7280', textTransform: 'uppercase' }}
      >
        {label}
      </div>
      <div style={{ fontWeight: 800, fontSize: 22, marginTop: 6 }}>{value}</div>
    </div>
  );
}

function Th({ children }: { children: ReactNode }) {
  return (
    <th
      style={{
        textAlign: 'left',
        padding: '12px 14px',
        fontSize: 12,
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
        color: '#6b7280',
        borderBottom: '1px solid #e5e7eb',
      }}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  strong = false,
}: {
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <td
      style={{
        padding: '12px 14px',
        borderBottom: '1px solid #f3f4f6',
        fontWeight: strong ? 700 : 400,
        color: '#111827',
        verticalAlign: 'top',
      }}
    >
      {children}
    </td>
  );
}

function ActionButton({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: '10px 16px',
        borderRadius: 12,
        border: 'none',
        background: disabled ? '#D1D5DB' : '#111827',
        color: 'white',
        fontWeight: 700,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      {children}
    </button>
  );
}

function SecondaryButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '10px 16px',
        borderRadius: 12,
        border: '1px solid #D1D5DB',
        background: 'white',
        color: '#111827',
        fontWeight: 700,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

function DangerButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '10px 16px',
        borderRadius: 12,
        border: 'none',
        background: '#DC2626',
        color: 'white',
        fontWeight: 700,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  fontFamily: 'Arial, sans-serif',
  background: 'linear-gradient(135deg, #f3f4f6 0%, #fafaf9 50%, #e5e7eb 100%)',
  padding: 24,
};

const threeColGrid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr 1fr',
  gap: 24,
  marginBottom: 24,
};

const twoColGrid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 24,
  marginBottom: 24,
};

const fullWidthGrid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr',
  gap: 24,
  marginBottom: 24,
};

const potSummaryGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gap: 16,
};

const draftBoardGridCompact: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 18,
};

const weightCardStyle: CSSProperties = {
  border: '1px solid #E5E7EB',
  borderRadius: 20,
  padding: 16,
  background: '#FFFFFF',
};

const weightHeaderStyle: CSSProperties = {
  fontSize: 22,
  fontWeight: 800,
  marginBottom: 14,
  paddingBottom: 10,
  borderBottom: '2px solid #F3F4F6',
};

const draftBoardRowStyle: CSSProperties = {
  padding: 12,
  borderRadius: 14,
  border: '1px solid #E5E7EB',
};

const bestAvailableRowStyle: CSSProperties = {
  padding: 14,
  borderRadius: 16,
  border: '1px solid #E5E7EB',
  background: '#F9FAFB',
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
  alignItems: 'center',
};

const ownerRosterGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 18,
};

const ownerRosterCardStyle: CSSProperties = {
  border: '1px solid #E5E7EB',
  borderRadius: 20,
  padding: 18,
  background: '#FFFFFF',
};

const ownerRosterHeaderStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  gap: 12,
  marginBottom: 14,
};

const ownerRosterNameStyle: CSSProperties = {
  fontSize: 22,
  fontWeight: 800,
};

const ownerRosterMetaStyle: CSSProperties = {
  marginTop: 6,
  color: '#6B7280',
  fontSize: 14,
};

const ownerRosterBadgeStyle: CSSProperties = {
  padding: '6px 10px',
  borderRadius: 999,
  background: '#111827',
  color: 'white',
  fontWeight: 700,
  fontSize: 12,
};

const ownerWeightGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
  gap: 10,
};

const ownerWeightSlotStyle: CSSProperties = {
  border: '1px solid #E5E7EB',
  borderRadius: 14,
  padding: 10,
};

const ownerWeightLabelStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: '#6B7280',
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
};

const ownerWeightNameStyle: CSSProperties = {
  marginTop: 6,
  fontWeight: 800,
  fontSize: 14,
  lineHeight: 1.2,
};

const ownerWeightSubStyle: CSSProperties = {
  marginTop: 4,
  color: '#6B7280',
  fontSize: 12,
};

const ownerDuplicateFlagStyle: CSSProperties = {
  marginTop: 6,
  display: 'inline-block',
  padding: '3px 8px',
  borderRadius: 999,
  background: '#DC2626',
  color: 'white',
  fontSize: 11,
  fontWeight: 700,
};

const statusPillGreen: CSSProperties = {
  display: 'inline-block',
  padding: '4px 10px',
  borderRadius: 999,
  background: '#22C55E',
  color: 'white',
  fontWeight: 700,
  fontSize: 12,
};

const statusPillYellow: CSSProperties = {
  display: 'inline-block',
  padding: '4px 10px',
  borderRadius: 999,
  background: '#F59E0B',
  color: 'white',
  fontWeight: 700,
  fontSize: 12,
};

const statusPillGray: CSSProperties = {
  display: 'inline-block',
  padding: '4px 10px',
  borderRadius: 999,
  background: '#9CA3AF',
  color: 'white',
  fontWeight: 700,
  fontSize: 12,
};

const historyDuplicatePillStyle: CSSProperties = {
  display: 'inline-block',
  padding: '4px 10px',
  borderRadius: 999,
  background: '#FEE2E2',
  color: '#991B1B',
  fontWeight: 700,
  fontSize: 12,
};

const historyNormalPillStyle: CSSProperties = {
  display: 'inline-block',
  padding: '4px 10px',
  borderRadius: 999,
  background: '#DCFCE7',
  color: '#166534',
  fontWeight: 700,
  fontSize: 12,
};

const pillStyle: CSSProperties = {
  background: 'rgba(255,255,255,0.08)',
  padding: '10px 14px',
  borderRadius: 999,
  fontWeight: 700,
};

const infoCard: CSSProperties = {
  padding: 16,
  borderRadius: 16,
  background: '#F9FAFB',
  border: '1px solid #E5E7EB',
};

const infoMiniStyle: CSSProperties = {
  width: '100%',
  borderRadius: 16,
  border: '1px solid #D1D5DB',
  padding: 12,
  fontSize: 14,
  background: '#F9FAFB',
  color: '#111827',
};

const textareaStyle: CSSProperties = {
  width: '100%',
  minHeight: 130,
  borderRadius: 16,
  border: '1px solid #D1D5DB',
  padding: 14,
  fontFamily: 'Arial, sans-serif',
  fontSize: 14,
};

const inputStyle: CSSProperties = {
  width: '100%',
  borderRadius: 16,
  border: '1px solid #D1D5DB',
  padding: 12,
  fontSize: 14,
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontWeight: 700,
  marginBottom: 8,
};

const tableWrap: CSSProperties = {
  maxHeight: 420,
  overflow: 'auto',
  border: '1px solid #E5E7EB',
  borderRadius: 16,
};

const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  background: 'white',
};

const emptyTd: CSSProperties = {
  padding: 18,
  color: '#6B7280',
  textAlign: 'center',
};

const duplicateWarningBoxStyle: CSSProperties = {
  marginTop: 14,
  padding: 14,
  borderRadius: 16,
  background: '#FEF2F2',
  border: '1px solid #FCA5A5',
};

const duplicateWarningTitleStyle: CSSProperties = {
  fontWeight: 800,
  color: '#991B1B',
  marginBottom: 6,
  fontSize: 15,
};

const duplicateWarningTextStyle: CSSProperties = {
  color: '#7F1D1D',
  fontSize: 14,
  lineHeight: 1.4,
};

const duplicateCheckboxRowStyle: CSSProperties = {
  display: 'flex',
  gap: 10,
  alignItems: 'center',
  marginTop: 12,
  fontSize: 14,
  color: '#7F1D1D',
  fontWeight: 700,
};
