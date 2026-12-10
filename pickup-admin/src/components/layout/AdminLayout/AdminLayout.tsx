'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { EmptyState } from '@/components/ui/EmptyState/EmptyState';
import { Sidebar } from '@/components/layout/Sidebar/Sidebar';
import { Header } from '@/components/layout/Header/Header';
import styles from './AdminLayout.module.css';

interface AdminLayoutProps {
  children: React.ReactNode;
  pageTitle?: string;
}

export function AdminLayout({ children, pageTitle }: AdminLayoutProps) {
  const pathname = usePathname();
  const connected = /^\/(dashboard|drivers|kyc|vehicles|bank-approvals|payouts)(\/|$)/.test(pathname);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleSidebar = () => setSidebarCollapsed((v) => !v);
  const toggleMobile = () => setMobileOpen((v) => !v);
  const closeMobile = () => setMobileOpen(false);

  return (
    <div
      className={`${styles.layout} ${sidebarCollapsed ? styles['layout--collapsed'] : ''}`}
    >
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        mobileOpen={mobileOpen}
        onMobileClose={closeMobile}
      />

      <div className={styles.content}>
        <Header pageTitle={pageTitle} onMobileMenuToggle={toggleMobile} />
        <main className={styles.main} id="main-content">
          {connected ? children : <EmptyState title={pageTitle ?? 'Module not integrated'}
            description="This module is not connected to live backend APIs. Mock data and administrative actions are disabled." />}
        </main>
      </div>
    </div>
  );
}
