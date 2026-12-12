import { ProfileForm } from '../components/auth/ProfileForm';
import { PageWrapper } from '../components/layout/PageWrapper';
import { GlassCard } from '../components/ui/GlassCard';
import { useAuth } from '../hooks/useAuth';

export default function ProfilePage() {
  const { user } = useAuth();
  return (
    <PageWrapper title="Profile" description="Your name and account details.">
      <GlassCard hoverable={false} maxW="2xl">
        {user && <ProfileForm key={user.id} user={user} />}
      </GlassCard>
    </PageWrapper>
  );
}
