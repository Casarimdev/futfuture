import { useLocalSearchParams } from 'expo-router';
import { AnnouncementDetailView } from '../../../announcements/AnnouncementDetailView';
import { useAuth } from '../../../auth/AuthProvider';
import { usePermissions } from '../../../auth/usePermissions';

/** Um comunicado. O treinador lê o enviado; envios e cancelar só para dono e admin. */
export default function AnnouncementRoute() {
  const { school } = useAuth();
  const { writeAnnouncements } = usePermissions();
  const { id } = useLocalSearchParams<{ id: string }>();
  return school && id ? (
    <AnnouncementDetailView school={school} announcementId={id} canWrite={writeAnnouncements} />
  ) : null;
}
