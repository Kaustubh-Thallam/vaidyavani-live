import { Link } from 'react-router-dom';
import { Button } from '../components/Button';

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cream dark:bg-dark-bg px-4">
      <div className="text-center">
        <p className="font-display text-3xl font-bold text-primary dark:text-dark-primary mb-2">
          404
        </p>
        <h1 className="font-display text-xl font-semibold mb-2">Page not found</h1>
        <p className="text-ink/50 dark:text-dark-ink/50 mb-6">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <Link to="/">
          <Button variant="primary">Go to overview</Button>
        </Link>
      </div>
    </div>
  );
}

export function ForbiddenPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cream dark:bg-dark-bg px-4">
      <div className="text-center">
        <p className="font-display text-3xl font-bold text-danger mb-2">403</p>
        <h1 className="font-display text-xl font-semibold mb-2">Access denied</h1>
        <p className="text-ink/50 dark:text-dark-ink/50 mb-6">
          Your role does not have permission to view this page.
        </p>
        <Link to="/">
          <Button variant="primary">Go to overview</Button>
        </Link>
      </div>
    </div>
  );
}

