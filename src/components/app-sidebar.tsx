"use client"

import { useState, useEffect } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { 
  Home, LayoutDashboard, Package, Trash2, ChartColumn, Bell,
  Settings, Inbox, ArrowLeftRight, ClipboardCheck, Folder, 
  Flame, MapPin, Building2, LogOut, ChevronRight, ChevronDown,
  Users, History, PackageCheck, AlertCircle, BarChart3, Shield, ShieldCheck, Boxes,
  CalendarDays, FileCheck, Plus
} from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { logout } from "@/app/actions/auth"
import { LOGO_ABMED_B64 } from "@/lib/logoabmed-b64"
import { getCurrentUser, canAccessAdminModule, User as AdminUser } from "@/app/dashboard/admin/adminMockData"
import { SAMPLE_CATEGORIES, getSampleCategorySlug } from "@/types/sample-types"
import "@/utils/waste-locations"
import "@/utils/sample-reset"

export function AppSidebar() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { isMobile, setOpenMobile } = useSidebar()
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null)

  useEffect(() => {
    setCurrentUser(getCurrentUser())
  }, [pathname])

  const isCenterUser = 
    currentUser?.role === "Centre Apporteur" || 
    currentUser?.matricule?.startsWith("CTR-") || 
    currentUser?.username?.startsWith("CTR-")

  // Module Administration réservé à Admin EGED, Yossounon CHABI et Jocelyne SATCHIVI
  const showAdminModule = canAccessAdminModule(currentUser)

  // Fermeture automatique du volet mobile lors de la navigation
  useEffect(() => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }, [pathname, searchParams, isMobile, setOpenMobile])

  // State pour suivre les menus déroulants ouverts
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    dashboards: false,
    samples: true,
    waste: false,
    reports: false,
    alerts: false,
    admin: false,
  })

  // State pour suivre le sous-module d'échantillon actuellement déroulé
  const [openSampleSubmodule, setOpenSampleSubmodule] = useState<string | null>("pms")
  const [openSampleDashboards, setOpenSampleDashboards] = useState(true)

  // Synchronisation de l'accordéon selon l'URL active
  useEffect(() => {
    const typeParam = searchParams?.get('type') || searchParams?.get('category')
    const detectedSlug = getSampleCategorySlug(typeParam) || (pathname.includes('/category/') ? pathname.split('/category/')[1]?.split('/')[0] : null)
    
    if (detectedSlug) {
      setOpenSampleSubmodule(detectedSlug)
    }

    if (pathname === '/dashboard/analytics') {
      setOpenSections({ dashboards: true, samples: false, waste: false, reports: false, alerts: false, admin: false })
    } else if (pathname === '/dashboard/waste/analytics') {
      // Tableau de bord Déchets → ouvre Tableaux de Bord, PAS Gestion des déchets
      setOpenSections({ dashboards: true, samples: false, waste: false, reports: false, alerts: false, admin: false })
    } else if (pathname.includes('/analytics')) {
      setOpenSections({ dashboards: true, samples: false, waste: false, reports: false, alerts: false, admin: false })
    } else if (
      (pathname.includes('/waste') || pathname.includes('/destructions')) &&
      !pathname.includes('/analytics')
    ) {
      // Les vrais sous-modules déchets (hors analytics)
      setOpenSections({ dashboards: false, samples: false, waste: true, reports: false, alerts: false, admin: false })
    } else if (
      !pathname.includes('/waste') && (
        pathname.includes('/receptions') || 
        pathname.includes('/movements') || 
        pathname.includes('/inventory') || 
        pathname.includes('/locations') || 
        pathname.includes('/samples') || 
        pathname.includes('/documents')
      )
    ) {
      setOpenSections({ dashboards: false, samples: true, waste: false, reports: false, alerts: false, admin: false })
    } else if (pathname.includes('/reports')) {
      setOpenSections({ dashboards: false, samples: false, waste: false, reports: true, alerts: false, admin: false })
    } else if (pathname.includes('/alerts')) {
      setOpenSections({ dashboards: false, samples: false, waste: false, reports: false, alerts: true, admin: false })
    } else if (pathname.includes('/admin') || pathname.includes('/initialization')) {
      setOpenSections({ dashboards: false, samples: false, waste: false, reports: false, alerts: false, admin: true })
    } else {
      setOpenSections({ dashboards: false, samples: false, waste: false, reports: false, alerts: false, admin: false })
    }
  }, [pathname, searchParams])

  // Clic manuel : Mode Accordéon fluide (ouvre la section demandée et referme les autres)
  const toggleSection = (section: string) => {
    setOpenSections(prev => ({
      dashboards: section === 'dashboards' ? !prev.dashboards : false,
      samples: section === 'samples' ? !prev.samples : false,
      waste: section === 'waste' ? !prev.waste : false,
      reports: section === 'reports' ? !prev.reports : false,
      alerts: section === 'alerts' ? !prev.alerts : false,
      admin: section === 'admin' ? !prev.admin : false,
    }))
  }

  const toggleSampleSubmodule = (catSlug: string) => {
    setOpenSampleSubmodule(prev => prev === catSlug ? null : catSlug)
  }

  const isActive = (path: string) => pathname === path
  const statusParam = searchParams?.get('status')
  const typeParam = searchParams?.get('type') || searchParams?.get('category')
  const isAllReceptions = pathname === '/dashboard/receptions' && (!statusParam || statusParam === 'all')

  return (
    <Sidebar variant="sidebar" className="border-r border-sidebar-border shadow-sm bg-sidebar text-sidebar-foreground">
      {/* En-tête sur fond BLANC pur (Jour & Nuit) avec Logo Officiel eGED aux Couleurs Originales */}
      <SidebarHeader className="h-[72px] px-3.5 flex items-center justify-center bg-white dark:bg-card border-b border-border/40 shrink-0 transition-colors">
        <Link href="/dashboard" className="flex items-center justify-center w-full h-full py-1">
          <Image 
            src="/logoeGED.png" 
            alt="eGED - Gestion des échantillons et déchets pharmaceutiques" 
            width={240} 
            height={90} 
            className="h-[52px] w-auto max-w-full object-contain object-center transition-all mx-auto"
            priority 
          />
        </Link>
      </SidebarHeader>
      
      {/* Contenu principal de la navigation avec défilement fluide */}
      <SidebarContent className="px-2 py-2 gap-0 overflow-y-auto flex-1">
        <SidebarGroup className="p-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {isCenterUser ? (
                <>
                  {/* ─── ESPACE RESTREINT DÉDIÉ : CENTRES APPORTEURS ─── */}
                  
                  {/* 1. ACCUEIL ÉTABLISSEMENT */}
                  <SidebarMenuItem>
                    <SidebarMenuButton 
                      asChild 
                      className={`h-9 px-2.5 text-xs font-bold rounded-lg transition-all ${
                        isActive('/dashboard') 
                          ? "bg-white/20 text-white font-extrabold shadow-xs" 
                          : "text-white hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      <Link href="/dashboard" className="flex items-center gap-2.5 w-full">
                        <Home className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                        <span className="font-bold text-white tracking-wide truncate">Accueil Établissement</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>

                  {/* 2. PRISE DE RENDEZ-VOUS */}
                  <SidebarMenuItem>
                    <SidebarMenuButton 
                      asChild 
                      className={`h-9 px-2.5 text-xs font-bold rounded-lg transition-all ${
                        isActive('/dashboard/appointments') 
                          ? "bg-white/20 text-white font-extrabold shadow-xs" 
                          : "text-white hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      <Link href="/dashboard/appointments" className="flex items-center gap-2.5 w-full">
                        <CalendarDays className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                        <span className="font-bold text-white tracking-wide truncate">Prise de Rendez-vous</span>
                        <span className="ml-auto bg-emerald-400/30 text-emerald-100 text-[10px] font-bold px-1.5 py-0.5 rounded">RDV</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>

                  {/* 3. DOCUMENTS & ATTESTATIONS */}
                  <SidebarMenuItem>
                    <SidebarMenuButton 
                      asChild 
                      className={`h-9 px-2.5 text-xs font-bold rounded-lg transition-all ${
                        isActive('/dashboard/center-documents') 
                          ? "bg-white/20 text-white font-extrabold shadow-xs" 
                          : "text-white hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      <Link href="/dashboard/center-documents" className="flex items-center gap-2.5 w-full">
                        <FileCheck className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                        <span className="font-bold text-white tracking-wide truncate">Mes Documents & Guides</span>
                        <span className="ml-auto bg-purple-400/30 text-purple-100 text-[10px] font-bold px-1.5 py-0.5 rounded">PDF</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>

                  {/* 4. PROFIL DU CENTRE */}
                  <SidebarMenuItem>
                    <SidebarMenuButton 
                      asChild 
                      className={`h-9 px-2.5 text-xs font-bold rounded-lg transition-all ${
                        isActive('/dashboard/profile') 
                          ? "bg-white/20 text-white font-extrabold shadow-xs" 
                          : "text-white hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      <Link href="/dashboard/profile" className="flex items-center gap-2.5 w-full">
                        <Building2 className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                        <span className="font-bold text-white tracking-wide truncate">Profil Établissement</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              ) : (
                <>
                  {/* 1. ACCUEIL */}
                  <SidebarMenuItem>
                <SidebarMenuButton 
                  asChild 
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg transition-all ${
                    isActive('/dashboard') 
                      ? "bg-white/20 text-white font-extrabold shadow-xs" 
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <Link href="/dashboard" className="flex items-center gap-2.5 w-full">
                    <Home className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide">Accueil</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>

              {/* 2. TABLEAUX DE BORD */}
              <SidebarMenuItem>
                <SidebarMenuButton 
                  onClick={() => toggleSection('dashboards')}
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg w-full justify-between cursor-pointer transition-all ${
                    pathname.includes('/analytics')
                      ? "bg-white/20 text-white font-extrabold shadow-xs"
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <LayoutDashboard className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide truncate">Tableaux de Bord</span>
                  </div>
                  {openSections.dashboards ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-white" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-white/80" />
                  )}
                </SidebarMenuButton>
                {openSections.dashboards && (
                  <SidebarMenuSub className="my-1 border-l border-white/30 ml-3.5 pl-2 space-y-0.5">
                    {/* ÉCHANTILLONS PHARMACEUTIQUES & SES SOUS-MODULES */}
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => setOpenSampleDashboards(prev => !prev)}
                        className={`flex items-center justify-between w-full h-7.5 px-2 text-xs rounded-md transition-colors cursor-pointer ${
                          pathname === '/dashboard/analytics'
                            ? "bg-white/20 text-white font-bold"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Package className="h-3.5 w-3.5 shrink-0 text-current" />
                          <span className="truncate">Échantillons pharmaceutiques</span>
                        </div>
                        {openSampleDashboards ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-white/90" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/70" />
                        )}
                      </button>

                      {openSampleDashboards && (
                        <div className="border-l border-white/25 ml-2.5 pl-2 py-0.5 space-y-0.5">
                          {/* Vue Globale */}
                          <SidebarMenuSubItem>
                            <Link
                              href="/dashboard/analytics"
                              className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                pathname === '/dashboard/analytics' && !typeParam
                                  ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                  : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                              }`}
                            >
                              <LayoutDashboard className="h-3.5 w-3.5 shrink-0 text-current" />
                              <span className="truncate">Vue Globale Échantillons</span>
                            </Link>
                          </SidebarMenuSubItem>

                          {/* 5 Sous-modules de Tableaux de bord */}
                          {SAMPLE_CATEGORIES.map((cat) => {
                            const isDashActive = pathname === '/dashboard/analytics' && typeParam === cat.slug
                            return (
                              <SidebarMenuSubItem key={`dash-${cat.slug}`}>
                                <Link
                                  href={`/dashboard/analytics?type=${cat.slug}`}
                                  className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                    isDashActive
                                      ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                      : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                                  }`}
                                >
                                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                  <span className="truncate">{cat.label}</span>
                                </Link>
                              </SidebarMenuSubItem>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {/* DÉCHETS PHARMACEUTIQUES */}
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/waste/analytics" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/waste/analytics')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Déchets pharmaceutiques</span>
                      </Link>
                    </SidebarMenuSubItem>
                  </SidebarMenuSub>
                )}
              </SidebarMenuItem>

              {/* 2b. RÉPERTOIRE DES CENTRES APPORTEURS */}
              <SidebarMenuItem>
                <SidebarMenuButton 
                  asChild 
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg transition-all ${
                    isActive('/dashboard/centers') 
                      ? "bg-white/20 text-white font-extrabold shadow-xs" 
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <Link href="/dashboard/centers" className="flex items-center gap-2.5 w-full">
                    <Building2 className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide truncate">Centres Apporteurs</span>
                    <span className="ml-auto bg-emerald-500/30 text-emerald-100 text-[10px] font-mono px-1.5 py-0.5 rounded font-bold">CTR</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>

              {/* 2c. GESTION DES RENDEZ-VOUS & RÉCEPTIONS */}
              <SidebarMenuItem>
                <SidebarMenuButton 
                  asChild 
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg transition-all ${
                    isActive('/dashboard/appointments') 
                      ? "bg-white/20 text-white font-extrabold shadow-xs" 
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <Link href="/dashboard/appointments" className="flex items-center gap-2.5 w-full">
                    <CalendarDays className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide truncate">Rendez-vous & Créneaux</span>
                    <span className="ml-auto bg-blue-500/30 text-blue-100 text-[10px] font-mono px-1.5 py-0.5 rounded font-bold">RDV</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>

              {/* 3. GESTION DES ÉCHANTILLONS PHARMACEUTIQUES */}
              <SidebarMenuItem>
                <SidebarMenuButton 
                  onClick={() => toggleSection('samples')}
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg w-full justify-between cursor-pointer transition-all ${
                    (pathname.includes('/receptions') || pathname.includes('/movements') || pathname.includes('/inventory') || pathname.includes('/locations') || pathname.includes('/samples') || pathname.includes('/documents')) && !pathname.includes('/waste')
                      ? "bg-white/20 text-white font-extrabold shadow-xs"
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Package className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide truncate">Gestion des échantillons</span>
                  </div>
                  {openSections.samples ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-white" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-white/80" />
                  )}
                </SidebarMenuButton>
                {openSections.samples && (
                  <SidebarMenuSub className="my-1 border-l border-white/30 ml-2.5 pl-1.5 space-y-1">
                    {SAMPLE_CATEGORIES.map((cat) => {
                      const isCatOpen = openSampleSubmodule === cat.slug
                      const activeTypeParam = searchParams?.get('type') || searchParams?.get('category')
                      const currentSlug = getSampleCategorySlug(activeTypeParam) || (pathname.includes('/category/') ? pathname.split('/category/')[1]?.split('/')[0] : null)
                      const isCatActive = currentSlug === cat.slug

                      return (
                        <div key={cat.slug} className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => toggleSampleSubmodule(cat.slug)}
                            className={`w-full flex items-center justify-between h-8 px-2 rounded-md text-[11px] font-bold transition-all text-left cursor-pointer ${
                              isCatActive
                                ? "bg-white/20 text-white font-extrabold shadow-2xs border-l-2 border-emerald-400"
                                : "text-white/90 hover:bg-white/15 hover:text-white"
                            }`}
                          >
                            <div className="flex items-center gap-1.5 truncate">
                              <span 
                                className="w-2 h-2 rounded-full shrink-0" 
                                style={{ backgroundColor: cat.color }}
                              />
                              <span className="truncate">{cat.label}</span>
                            </div>
                            {isCatOpen ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-white/90" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/70" />
                            )}
                          </button>

                          {isCatOpen && (
                            <div className="border-l border-white/25 ml-2.5 pl-2 py-0.5 space-y-0.5">
                              {/* 1. Toutes les Réceptions */}
                              <SidebarMenuSubItem>
                                <Link 
                                  href={`/dashboard/receptions?type=${cat.slug}`} 
                                  className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                    pathname === '/dashboard/receptions' && (!statusParam || statusParam === 'all') && isCatActive
                                      ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                      : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                                  }`}
                                >
                                  <Inbox className="h-3.5 w-3.5 shrink-0 text-current" />
                                  <span className="truncate">Toutes les Réceptions</span>
                                </Link>
                              </SidebarMenuSubItem>

                              {/* 3. Nouvelle Réception */}
                              <SidebarMenuSubItem>
                                <Link 
                                  href={`/dashboard/receptions/new?type=${encodeURIComponent(cat.label)}`} 
                                  className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                    pathname === '/dashboard/receptions/new' && isCatActive
                                      ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                      : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                                  }`}
                                >
                                  <Plus className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                                  <span className="truncate">Nouvelle Réception</span>
                                </Link>
                              </SidebarMenuSubItem>

                              {/* 5. Stocks & Armoires */}
                              <SidebarMenuSubItem>
                                <Link 
                                  href={`/dashboard/samples?type=${cat.slug}`} 
                                  className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                    pathname === '/dashboard/samples' && isCatActive
                                      ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                      : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                                  }`}
                                >
                                  <Package className="h-3.5 w-3.5 shrink-0 text-current" />
                                  <span className="truncate">Stocks & Armoires</span>
                                </Link>
                              </SidebarMenuSubItem>

                              {/* 6. Mouvements & Traçabilité */}
                              <SidebarMenuSubItem>
                                <Link 
                                  href={`/dashboard/movements?type=${cat.slug}`} 
                                  className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                    pathname === '/dashboard/movements' && isCatActive
                                      ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                      : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                                  }`}
                                >
                                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-current" />
                                  <span className="truncate">Mouvements & Traçabilité</span>
                                </Link>
                              </SidebarMenuSubItem>

                              {/* 7. Inventaires & Contrôles */}
                              <SidebarMenuSubItem>
                                <Link 
                                  href={`/dashboard/inventory?type=${cat.slug}`} 
                                  className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                    pathname === '/dashboard/inventory' && isCatActive
                                      ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                      : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                                  }`}
                                >
                                  <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-current" />
                                  <span className="truncate">Inventaires & Contrôles</span>
                                </Link>
                              </SidebarMenuSubItem>

                              {/* 8. Localisations */}
                              <SidebarMenuSubItem>
                                <Link 
                                  href={`/dashboard/locations?type=${cat.slug}`} 
                                  className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                    pathname === '/dashboard/locations' && isCatActive
                                      ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                      : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                                  }`}
                                >
                                  <MapPin className="h-3.5 w-3.5 shrink-0 text-current" />
                                  <span className="truncate">Localisations</span>
                                </Link>
                              </SidebarMenuSubItem>

                              {/* 9. Documentation & Certificats */}
                              <SidebarMenuSubItem>
                                <Link 
                                  href={`/dashboard/documents?type=${cat.slug}`} 
                                  className={`flex items-center gap-2 h-7 px-2 text-[11px] rounded-md transition-colors w-full ${
                                    pathname === '/dashboard/documents' && isCatActive
                                      ? "bg-white text-[#1B5C2E] font-bold shadow-xs"
                                      : "text-white/80 hover:text-white hover:bg-white/10 font-medium"
                                  }`}
                                >
                                  <Folder className="h-3.5 w-3.5 shrink-0 text-current" />
                                  <span className="truncate">Documentation & Certificats</span>
                                </Link>
                              </SidebarMenuSubItem>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </SidebarMenuSub>
                )}
              </SidebarMenuItem>

              {/* 4. GESTION DES DÉCHETS PHARMACEUTIQUES */}
              <SidebarMenuItem>
                <SidebarMenuButton 
                  onClick={() => toggleSection('waste')}
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg w-full justify-between cursor-pointer transition-all ${
                    ((pathname.includes('/waste') || pathname.includes('/destructions')) && pathname !== '/dashboard/waste/analytics')
                      ? "bg-white/20 text-white font-extrabold shadow-xs"
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Trash2 className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide truncate">Gestion des déchets</span>
                  </div>
                  {openSections.waste ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-white" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-white/80" />
                  )}
                </SidebarMenuButton>
                {openSections.waste && (
                  <SidebarMenuSub className="my-1 border-l border-white/30 ml-3.5 pl-2 space-y-0.5">
                    {/* P1 CORRIGÉ: Toutes les Réceptions pointe vers la liste */}
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/waste" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/waste')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <Inbox className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Toutes les Réceptions</span>
                      </Link>
                    </SidebarMenuSubItem>
                    {/* P1 CORRIGÉ: Nouvelle Réception pointe vers le formulaire */}
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/waste/new" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/waste/new')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <PackageCheck className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Nouvelle Réception</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/waste/stock" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/waste/stock')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <Boxes className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Stock des Déchets</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/waste/locations" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/waste/locations')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Localisation</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/waste/inventory" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/waste/inventory')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Inventaire</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/destructions" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/destructions')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <Flame className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Destruction</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/waste/movements" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/waste/movements')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <History className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Historique &amp; Mouvements</span>
                      </Link>
                    </SidebarMenuSubItem>
                    {/* Documentation Déchets propre à la gestion des déchets */}
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/waste/documents" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/waste/documents')
                            ? "bg-white text-red-600 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <Folder className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Documentation Déchets</span>
                      </Link>
                    </SidebarMenuSubItem>
                  </SidebarMenuSub>
                )}
              </SidebarMenuItem>

              {/* 5. RAPPORTS ET STATISTIQUES */}
              <SidebarMenuItem>
                <SidebarMenuButton 
                  onClick={() => toggleSection('reports')}
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg w-full justify-between cursor-pointer transition-all ${
                    pathname.includes('/reports')
                      ? "bg-white/20 text-white font-extrabold shadow-xs"
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <ChartColumn className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide truncate">Rapports & Statistiques</span>
                  </div>
                  {openSections.reports ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-white" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-white/80" />
                  )}
                </SidebarMenuButton>
                {openSections.reports && (
                  <SidebarMenuSub className="my-1 border-l border-white/30 ml-3.5 pl-2 space-y-0.5">
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/reports" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/reports')
                            ? "bg-white text-[#003B5C] font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <BarChart3 className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Générateur de Rapports</span>
                      </Link>
                    </SidebarMenuSubItem>
                  </SidebarMenuSub>
                )}
              </SidebarMenuItem>

              {/* 6. ALERTES */}
              <SidebarMenuItem>
                <SidebarMenuButton 
                  onClick={() => toggleSection('alerts')}
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg w-full justify-between cursor-pointer transition-all ${
                    pathname.includes('/alerts')
                      ? "bg-white/20 text-white font-extrabold shadow-xs"
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Bell className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide truncate">Alertes & Notifications</span>
                  </div>
                  {openSections.alerts ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-white" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-white/80" />
                  )}
                </SidebarMenuButton>
                {openSections.alerts && (
                  <SidebarMenuSub className="my-1 border-l border-white/30 ml-3.5 pl-2 space-y-0.5">
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/alerts" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/alerts')
                            ? "bg-white text-amber-700 font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Journal des Alertes</span>
                      </Link>
                    </SidebarMenuSubItem>
                  </SidebarMenuSub>
                )}
              </SidebarMenuItem>

              {/* 7. ADMINISTRATION (réservé aux comptes autorisés) */}
              {showAdminModule && (
              <SidebarMenuItem>
                <SidebarMenuButton 
                  onClick={() => toggleSection('admin')}
                  className={`h-9 px-2.5 text-xs font-bold rounded-lg w-full justify-between cursor-pointer transition-all ${
                    (pathname.includes('/admin') || pathname.includes('/initialization'))
                      ? "bg-white/20 text-white font-extrabold shadow-xs"
                      : "text-white hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Settings className="h-4.5 w-4.5 shrink-0 text-white" strokeWidth={2.2} />
                    <span className="font-bold text-white tracking-wide truncate">Administration</span>
                  </div>
                  {openSections.admin ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-white" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-white/80" />
                  )}
                </SidebarMenuButton>
                {openSections.admin && (
                  <SidebarMenuSub className="my-1 border-l border-white/30 ml-3.5 pl-2 space-y-0.5">
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/admin" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/admin')
                            ? "bg-white text-[#0B5ED7] font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <LayoutDashboard className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Vue Globale Admin</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/admin/users" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/admin/users')
                            ? "bg-white text-[#0B5ED7] font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <Users className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Utilisateurs & Rôles</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/admin/services" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/admin/services')
                            ? "bg-white text-[#0B5ED7] font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Services & Directions</span>
                      </Link>
                    </SidebarMenuSubItem>
                    {/* P2 CORRIGÉ: Rôles ajouté */}
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/admin/roles" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/admin/roles')
                            ? "bg-white text-[#0B5ED7] font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <Shield className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Rôles</span>
                      </Link>
                    </SidebarMenuSubItem>
                    {/* P2 CORRIGÉ: Permissions ajouté */}
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/admin/permissions" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/admin/permissions')
                            ? "bg-white text-[#0B5ED7] font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Permissions</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/admin/audit" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/admin/audit')
                            ? "bg-white text-[#0B5ED7] font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <History className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Journaux d'audit</span>
                      </Link>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <Link 
                        href="/dashboard/initialization" 
                        className={`flex items-center gap-2 h-7.5 px-2 text-xs rounded-md transition-colors w-full ${
                          isActive('/dashboard/initialization')
                            ? "bg-white text-[#0B5ED7] font-bold shadow-xs"
                            : "text-white/90 hover:text-white hover:bg-white/15 font-semibold"
                        }`}
                      >
                        <PackageCheck className="h-3.5 w-3.5 shrink-0 text-current" />
                        <span className="truncate">Initialisation Stock</span>
                      </Link>
                    </SidebarMenuSubItem>
                  </SidebarMenuSub>
                )}
              </SidebarMenuItem>
              )}
                </>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* PIED DE LA SIDEBAR INSTITUTIONNEL SUR FOND BLANC PUR (JOUR & NUIT) */}
      <SidebarFooter className="p-3 border-t border-border/60 space-y-2 shrink-0 bg-white dark:bg-card transition-colors">
        <div className="flex items-center justify-center px-1 py-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img 
            src={LOGO_ABMED_B64}
            alt="Logo ABMed - Agence béninoise du Médicament et des autres produits de Santé" 
            style={{ height: '40px', width: 'auto', maxWidth: '200px', objectFit: 'contain' }}
          />
        </div>

        <form action={logout}>
          <SidebarMenuButton 
            type="submit" 
            className="h-9 px-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg w-full justify-start text-xs cursor-pointer shadow-xs transition-colors border-0"
          >
            <LogOut className="h-4 w-4 mr-2 shrink-0 text-white" strokeWidth={2.2} />
            <span className="font-bold text-white">Déconnexion</span>
          </SidebarMenuButton>
        </form>
      </SidebarFooter>
    </Sidebar>
  )
}
