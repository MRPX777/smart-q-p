import { useCallback, useRef, useState } from 'react';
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
import type { BroadcastEvent, StationCode, TvZoneCode } from './types/sqp';

type AppScreen = 'SPLASH' | 'LOGIN_SETUP' | 'STAFF' | 'TV';

function getInitialRoute(): {
  screen: AppScreen;
  tvZone: TvZoneCode;
} {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  const zone = params.get('zone') as TvZoneCode | null;
  if (mode === 'tv' && zone && TV_ZONE_MAP[zone]) {
    return { screen: 'TV', tvZone: zone };
  }
  return { screen: 'SPLASH', tvZone: 'TV_ZONE_2_OPD' };
}

export function App() {
  const initial = getInitialRoute();
  const [screen, setScreen] = useState<AppScreen>(initial.screen);
  const [staffUserId, setStaffUserId] = useState<string | null | undefined>(undefined);
  const [staffUsername, setStaffUsername] = useState<string>('เจ้าหน้าที่คัดกรอง');
  const [staffName, setStaffName] = useState<string>('เจ้าหน้าที่คัดกรอง');
  const [staffStation, setStaffStation] = useState<StationCode>('TRIAGE_GATE');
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

  const handleSplashFinish = useCallback(() => {
    setScreen('LOGIN_SETUP');
  }, []);

  const handleLoginStaff = useCallback((session: AuthenticatedStaffSession) => {
    setStaffUserId(session.userId);
    setStaffUsername(session.username);
    setStaffName(session.fullName);
    setStaffStation(session.stationCode);
    setScreen('STAFF');
  }, []);

  const handleLaunchTv = useCallback((zone: TvZoneCode) => {
    setTvZone(zone);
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
        onChangeStation={(nextStation) => setStaffStation(nextStation)}
        onOpenTvInNewTab={handleOpenTvInNewTab}
        onLogout={() => setScreen('LOGIN_SETUP')}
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
