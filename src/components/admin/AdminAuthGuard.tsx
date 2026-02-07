/**
 * Admin Authentication Guard
 * 
 * ## Modification Guide
 * - **Add Admin Emails**: Update ADMIN_EMAILS array
 * - **Change Redirect**: Modify the Navigate component's `to` prop
 * - **Add Role System**: Replace email check with role-based access
 */

import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Loader2 } from 'lucide-react';

// Authorized admin email addresses
const ADMIN_EMAILS = ['info@whateat.xyz'];

interface AdminAuthGuardProps {
  children: ReactNode;
}

export function AdminAuthGuard({ children }: AdminAuthGuardProps) {
  const { user, loading } = useAuth();

  // Show loading state while checking auth
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Redirect if not logged in
  if (!user) {
    return <Navigate to="/" replace />;
  }

  // Redirect if email is not in admin list
  const isAdmin = user.email && ADMIN_EMAILS.includes(user.email.toLowerCase());
  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export function isAdminEmail(email: string | undefined): boolean {
  return !!email && ADMIN_EMAILS.includes(email.toLowerCase());
}
