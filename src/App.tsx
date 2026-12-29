import { useCallback, useEffect, useRef, useState } from 'react';
import { LoginSetupScreen, type AuthenticatedStaffSession } from './components/LoginSetupScreen';
import { SplashScreen } from './components/SplashScreen';
import { StaffConsoleScreen } from './components/StaffConsoleScreen';
import { TvDisplayScreen } from './components/TvDisplayScreen';
import { useSqpStore } from './hooks/useSqpStore';
import {
  announceBilingualQueue,
  announceEmergencyCodeCall,
  playCodeCallAlert,
  stopAllCodeCallAudioAndTimers,
} from './lib/speech';
import { getTvZoneForStation, TV_ZONE_MAP } from './lib/stations';
import { isSupabaseConfigured, supabase } from './lib/supabaseClient';
import type { BroadcastEvent, StationCode, TvZoneCode } from './types/sqp';

type AppScreen = 'SPLASH' | 'LOGIN_SETUP' | 'STAFF' | 'TV';

const ACTIVE_STAFF_SESSION_KEY = 'sqp_active_staff_session_v1';

interface SavedStaffSession {
  userId?: string | null;
  username: string;
  fullName: string;
  stationCode: StationCode;
}

function readSavedStaffSession(): SavedStaffSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_STAFF_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedStaffSession;
    if (parsed && parsed.username && parsed.stationCode) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveStaffSession(session: SavedStaffSession | null) {
  try {
    if (!session) {
      localStorage.removeItem(ACTIVE_STAFF_SESSION_KEY);
    } else {
      localStorage.setItem(ACTIVE_STAFF_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

function getInitialRoute(): {
  screen: AppScreen;
  tvZone: TvZoneCode;
  savedStaff: SavedStaffSession | null;
} {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  const zone = params.get('zone') as TvZoneCode | null;
  if (mode === 'tv' && zone && TV_ZONE_MAP[zone]) {
    return { screen: 'TV', tvZone: zone, savedStaff: null };
  }
  const savedStaff = readSavedStaffSession();
  if (savedStaff) {
    return { screen: 'STAFF', tvZone: 'TV_ZONE_2_OPD', savedStaff };
  }
  return { screen: 'SPLASH', tvZone: 'TV_ZONE_2_OPD', savedStaff: null };
}

export function App() {
  const initial = getInitialRoute();
  const [screen, setScreen] = useState<AppScreen>(initial.screen);
  const [staffUserId, setStaffUserId] = useState<string | null | undefined>(
    initial.savedStaff?.userId
  );
  const [staffUsername, setStaffUsername] = useState<string>(
    initial.savedStaff?.username ?? 'เจ้าหน้าที่คัดกรอง'
  );
  const [staffName, setStaffName] = useState<string>(
    initial.savedStaff?.fullName ?? 'เจ้าหน้าที่คัดกรอง'
  );
  const [staffStation, setStaffStation] = useState<StationCode>(
    initial.savedStaff?.stationCode ?? 'ROUTING_01' as StationCode
  );
  const [tvZone, setTvZone] = useState<TvZoneCode>(initial.tvZone);
  const [blinkTrigger, setBlinkTrigger] = useState<number>(0);
  const [isAnnouncing, setIsAnnouncing] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const screenRef = useRef(screen);
  screenRef.current = screen;
  const tvZoneRef = useRef(tvZone);
  tvZoneRef.current = tvZone;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const lastTriggeredCodeIdRef = useRef<string | null>(null);

  const handleBroadcast = useCallback((event: BroadcastEvent) => {
    // Handle Emergency CODE CALL & Kill-Switch across ALL screens (Staff Console + TVs)
    if (event.type === 'CODE_CALL') {
      const codeId = event.codeCall?.id ?? null;
      if (codeId && lastTriggeredCodeIdRef.current === codeId) {
        return;
      }
      lastTriggeredCodeIdRef.current = codeId;
      if (soundEnabledRef.current) {
        if (event.codeCall) {
          void announceEmergencyCodeCall(event.codeCall);
        } else {
          playCodeCallAlert();
        }
      }
      return;
    }

    if (event.type === 'CODE_CALL_RESOLVE') {
      lastTriggeredCodeIdRef.current = null;
      stopAllCodeCallAudioAndTimers();
      return;
    }

    if (screenRef.current !== 'TV') return;

    if (event.type === 'CALL' || event.type === 'RECALL') {
      const currentZone = tvZoneRef.current;
      const targetRoom = event.targetRoomCode ?? event.stationCode;
      const zoneStations = TV_ZONE_MAP[currentZone].stations;
      const matchesZone =
        event.tvZone === currentZone || zoneStations.includes(targetRoom);

      if (matchesZone && event.queueNumber) {
        setBlinkTrigger((n) => n + 1);
        if (soundEnabledRef.current) {
          announceBilingualQueue(event.queueNumber, targetRoom, {
            onStart: () => setIsAnnouncing(true),
            onEnd: () => setIsAnnouncing(false),
          });
        }
      }
    }
  }, []);

  const store = useSqpStore(handleBroadcast);

  // Verify persisted Staff Console session against Supabase Auth on load / auth changes
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;

    if (screenRef.current === 'STAFF') {
      supabase.auth.getSession().then(({ data }) => {
        if (!active) return;
        if (!data.session?.user) {
          saveStaffSession(null);
          setScreen('LOGIN_SETUP');
        }
      });
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        saveStaffSession(null);
        if (screenRef.current === 'STAFF') {
          setScreen('LOGIN_SETUP');
        }
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleSplashFinish = useCallback(() => {
    setScreen('LOGIN_SETUP');
  }, []);

  const handleLoginStaff = useCallback((session: AuthenticatedStaffSession) => {
    setStaffUserId(session.userId);
    setStaffUsername(session.username);
    setStaffName(session.fullName);
    setStaffStation(session.stationCode);
    saveStaffSession({
      userId: session.userId,
      username: session.username,
      fullName: session.fullName,
      stationCode: session.stationCode,
    });
    setScreen('STAFF');
  }, []);

  const handleLaunchTv = useCallback((zone: TvZoneCode) => {
    setTvZone(zone);
    const url = `${window.location.pathname}?mode=tv&zone=${zone}`;
    window.history.replaceState({}, '', url);
    setScreen('TV');
  }, []);

  const handleTestTvVoice = useCallback(() => {
    setSoundEnabled(true);
    setBlinkTrigger((n) => n + 1);
    const sample =
      tvZone === 'TV_ZONE_1_ER'
        ? { q: 'E001', st: 'ER_ROOM' as StationCode }
        : tvZone === 'TV_ZONE_3_PHARM_FIN'
        ? { q: '039', st: 'PHARMACY' as StationCode }
        : { q: '042', st: 'EXAM_01' as StationCode };

    announceBilingualQueue(sample.q, sample.st, {
      onStart: () => setIsAnnouncing(true),
      onEnd: () => setIsAnnouncing(false),
    });
  }, [tvZone]);
  const handleOpenTvInNewTab = useCallback(() => {
    const zoneForStaff = getTvZoneForStation(staffStation) ?? tvZone;
    const url = `${window.location.origin}${window.location.pathname}?mode=tv&zone=${zoneForStaff}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }, [staffStation, tvZone]);

  if (screen === 'SPLASH') {
    return <SplashScreen onFinish={handleSplashFinish} />;
  }

  if (screen === 'LOGIN_SETUP') {
    return (
      <LoginSetupScreen
        stations={store.stations}
        isOnline={store.isOnline}
        onLoginStaff={handleLoginStaff}
        onLaunchTv={handleLaunchTv}
      />
    );
  }

  if (screen === 'STAFF') {
    return (
      <StaffConsoleScreen
        staffUserId={staffUserId}
        staffUsername={staffUsername}
        staffName={staffName}
        stationCode={staffStation}
        stations={store.stations}
        queues={store.queues}
        waitingQueues={store.waitingQueues}
        triageSummary={store.triageSummary}
        logs={store.logs}
        codeCalls={store.codeCalls}
        activeCodeCall={store.activeCodeCall}
        isOnline={store.isOnline}
        onCallQueue={(q, skippedOver) => store.callQueue(q, staffStation, staffName, skippedOver)}
        onRecallQueue={(q) => store.recallQueue(q, staffStation, staffName)}
        onCompleteQueue={(q) => store.completeQueue(q, staffStation, staffName)}
        onTransferQueue={(q, target) => store.transferQueue(q, target, staffStation, staffName)}
        onUpdateTriage={(q, newTriage) => store.updateTriageLevel(q, newTriage, staffStation, staffName)}
        onIssueQueue={(prefix, triage, room) => store.issueQueue(prefix, triage, room, staffName)}
        onTriggerCodeCall={(params) =>
          store.triggerCodeCall({
            ...params,
            staffName,
          })
        }
        onResolveCodeCall={(id) => store.resolveCodeCall(id, staffName)}
        onChangeStation={(nextStation) => {
          setStaffStation(nextStation);
          saveStaffSession({
            userId: staffUserId,
            username: staffUsername,
            fullName: staffName,
            stationCode: nextStation,
          });
        }}
        onOpenTvInNewTab={handleOpenTvInNewTab}
        onLogout={() => {
          saveStaffSession(null);
          setScreen('LOGIN_SETUP');
        }}
      />
    );
  }

  return (
    <TvDisplayScreen
      tvZone={tvZone}
      queues={store.queues}
      waitingQueues={store.waitingQueues}
      activeCodeCall={store.activeCodeCall}
      isOnline={store.isOnline}
      blinkTrigger={blinkTrigger}
      isAnnouncing={isAnnouncing}
      soundEnabled={soundEnabled}
      onToggleSound={() => setSoundEnabled((prev) => !prev)}
      onTestVoice={handleTestTvVoice}
      onExitTv={() => {
        if (window.location.search.includes('mode=tv')) {
          window.history.replaceState({}, '', window.location.pathname);
        }
        setScreen('LOGIN_SETUP');
      }}
    />
  );
}

export default App;
