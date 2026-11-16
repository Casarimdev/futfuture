import { AnnouncementsView } from '../../../announcements/AnnouncementsView';
import { useAuth } from '../../../auth/AuthProvider';
import { usePermissions } from '../../../auth/usePermissions';

/** Comunicados: todos os papéis leem (o treinador, só os enviados); dono e admin escrevem. */
export default function AnnouncementsRoute() {
  const { school } = useAuth();
  const { writeAnnouncements } = usePermissions();
  return school ? <AnnouncementsView school={school} canWrite={writeAnnouncements} /> : null;
}
