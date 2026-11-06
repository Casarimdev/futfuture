import { schoolToday } from '@futfuture/shared';
import { DEFAULT_SCHOOL_TIMEZONE, useAuth } from '../../auth/AuthProvider';
import { HomeView } from '../../home/HomeView';
import { useHomeData } from '../../home/useHomeData';
import { now } from '../../lib/clock';

/** Início do dono: lê os dados da escola e mostra o HomeView. */
export default function HomeScreen() {
  const { school, signOut } = useAuth();
  const at = now();
  const today = schoolToday(school?.timezone ?? DEFAULT_SCHOOL_TIMEZONE, at);
  const { core, history, finance, retryCore, retryHistory } = useHomeData(school, today);
  return (
    <HomeView
      school={school}
      at={at}
      core={core}
      history={history}
      finance={finance}
      retryCore={retryCore}
      retryHistory={retryHistory}
      onSignOut={() => void signOut()}
    />
  );
}
