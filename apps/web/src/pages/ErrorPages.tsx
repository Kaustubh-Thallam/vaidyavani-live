import { Suspense, lazy } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { Skeleton } from '../components/Skeleton';

const PillJarPhysics = lazy(() => import('../motion/PillJarPhysics'));

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cream dark:bg-dark-bg px-4 py-10">
      <div className="text-center max-w-md w-full space-y-4">
        <Suspense fallback={<Skeleton className="w-[320px] h-[220px] mx-auto rounded-2xl" />}>
          <PillJarPhysics />
        </Suspense>
        <div>
          <p className="font-display text-3xl font-bold text-primary dark:text-dark-primary mb-2">
            404
          </p>
          <h1 className="font-display text-xl font-semibold mb-2">Page not found</h1>
          <p className="text-ink/75 dark:text-dark-ink/75 mb-6">
            The page you&apos;re looking for doesn&apos;t exist or has been moved.
          </p>
          <Link to="/">
            <Button variant="primary">Go to overview</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ForbiddenPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cream dark:bg-dark-bg px-4">
      <div className="text-center">
        <p className="font-display text-3xl font-bold text-danger dark:text-red-400 mb-2">403</p>
        <h1 className="font-display text-xl font-semibold mb-2">Access denied</h1>
        <p className="text-ink/75 dark:text-dark-ink/75 mb-6">
          Your role does not have permission to view this page.
        </p>
        <Link to="/">
          <Button variant="primary">Go to overview</Button>
        </Link>
      </div>
    </div>
  );
}
