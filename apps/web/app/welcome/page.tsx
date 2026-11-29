import { ProfileSetup } from '@/components/account/ProfileSetup';

export const metadata = { title: 'Your profile', robots: { index: false } };

export default function Page() {
  return <ProfileSetup />;
}
