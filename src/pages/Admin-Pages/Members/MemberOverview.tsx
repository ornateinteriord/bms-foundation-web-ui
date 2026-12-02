import React, { useState, useMemo, useEffect, useRef, KeyboardEvent } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Grid,
  TextField,
  InputAdornment,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Divider,
  Avatar,
  Paper,
  Button,
  Alert,
  Pagination,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import PaymentsIcon from '@mui/icons-material/Payments';
import GroupIcon from '@mui/icons-material/Group';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import StorefrontIcon from '@mui/icons-material/Storefront';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import DataTable, { TableColumn } from 'react-data-table-component';
import {
  useGetAllMembersDetails,
  useGetAllTransactionDetails,
  useGetAllDailyPayouts,
  useGetROIBenefits,
} from '../../../api/Admin';
import { DASHBOARD_CUTSOM_STYLE } from '../../../utils/DataTableColumnsProvider';
import { getFormattedDate } from '../../../utils/common';
import { MuiDatePicker } from '../../../components/common/DateFilterComponent';

export type IncomeCategoryKey =
  | 'overall'
  | 'daily_roi'
  | 'roi_benefits'
  | 'level_benefits'
  | 'referral_benefits';

const INCOME_CATEGORY_OPTIONS: { value: IncomeCategoryKey; label: string }[] = [
  { value: 'overall', label: 'Overall Income (Aggregate)' },
  { value: 'daily_roi', label: 'Daily ROI' },
  { value: 'roi_benefits', label: 'ROI Benefits' },
  { value: 'level_benefits', label: 'Level Benefits' },
  { value: 'referral_benefits', label: 'Referral Benefits' },
];

const INCOME_CATEGORY_BADGE_CONFIG: Record<string, { label: string; bg: string; color: string }> = {
  daily_roi: { label: 'Daily ROI', bg: '#e0f2fe', color: '#0369a1' },
  roi_benefits: { label: 'ROI Benefits', bg: '#fef3c7', color: '#b45309' },
  level_benefits: { label: 'Level Benefits', bg: '#ede9fe', color: '#6d28d9' },
  referral_benefits: { label: 'Referral Benefits', bg: '#dcfce7', color: '#15803d' },
};

const parseAnyDate = (dateVal: any): Date | null => {
  if (!dateVal) return null;
  if (dateVal instanceof Date) {
    return isNaN(dateVal.getTime()) ? null : dateVal;
  }
  const str = String(dateVal).trim();
  if (!str) return null;
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const d = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
};

const extractTransactionAmount = (row: any): number => {
  if (!row) return 0;
  const candidates = [
    row.ew_credit,
    row.vw_credit,
    row.pw_credit,
    row.fd_credit,
    row.uw_credit,
    row.tw_credit,
    row.commission_amount,
    row.gross_amount,
    row.net_amount,
    row.amount,
    row.requested_amount,
    row.credit,
    row.bonus,
  ];
  for (const val of candidates) {
    if (val !== undefined && val !== null && val !== '' && val !== '0' && val !== 0) {
      const parsed = parseFloat(String(val).replace(/,/g, ''));
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
  }
  const desc = String(row.description || '');
  if (!desc) return 0;
  const dayMatch = desc.match(/(?:₹\s*)?(\d+(?:\.\d+)?)\s*\/\s*day/i);
  if (dayMatch && parseFloat(dayMatch[1]) > 0) return parseFloat(dayMatch[1]);
  const pctMatch = desc.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*₹?\s*(\d+(?:\.\d+)?)/i);
  if (pctMatch) {
    const rate = parseFloat(pctMatch[1]);
    const base = parseFloat(pctMatch[2]);
    if (rate > 0 && base > 0) return (base * rate) / 100;
  }
  const rupeeMatch = desc.match(/₹\s*(\d+(?:\.\d+)?)/);
  if (rupeeMatch && parseFloat(rupeeMatch[1]) > 0) return parseFloat(rupeeMatch[1]);
  return 0;
};

const classifyIncomeTransaction = (tx: any, sourceHint?: IncomeCategoryKey): IncomeCategoryKey | null => {
  if (!tx || typeof tx !== 'object') return null;
  const txType = String(tx.transaction_type || tx.transactionType || tx.type || '').toLowerCase();
  const benefitType = String(tx.benefit_type || '').toLowerCase();
  const category = String(tx.category || '').toLowerCase();
  const desc = String(tx.description || '').toLowerCase();

  // Exclude debits, withdrawals, transfers, package purchases
  if (
    txType.includes('withdrawal') ||
    txType.includes('debit') ||
    txType.includes('purchase') ||
    txType.includes('transfer') ||
    txType.includes('repayment')
  ) {
    return null;
  }

  // If sourced directly from dedicated endpoint, classify cleanly unless overridden
  if (sourceHint === 'roi_benefits') return 'roi_benefits';
  if (sourceHint === 'daily_roi') return 'daily_roi';

  // 1. ROI Benefits (ROI Level Benefit / Level Daily ROI / ROI Benefits)
  if (
    txType.includes('roi benefit') ||
    txType.includes('roi level') ||
    txType === 'level daily roi' ||
    benefitType.includes('roi benefit') ||
    benefitType.includes('roi level') ||
    desc.includes('roi benefit') ||
    desc.includes('roi level') ||
    desc.includes('level daily roi')
  ) {
    return 'roi_benefits';
  }

  // 2. Daily ROI / Daily Incentive / Single Level Income
  if (
    txType.includes('daily') ||
    txType.includes('roi payout') ||
    txType.includes('single level') ||
    txType.includes('single leg') ||
    benefitType.includes('daily') ||
    benefitType.includes('roi') ||
    desc.includes('daily roi') ||
    desc.includes('daily incentive') ||
    desc.includes('daily benefit')
  ) {
    return 'daily_roi';
  }

  // 3. Direct Referral Benefits (including Level 1 direct benefit from mlmService)
  if (
    txType.includes('referral') ||
    benefitType.includes('referral') ||
    desc.includes('referral') ||
    (benefitType.includes('direct') && (Number(tx.level) === 1 || txType.includes('direct') || desc.includes('1st level')))
  ) {
    return 'referral_benefits';
  }

  // 4. Level Benefits (Multi-level income)
  if (
    txType.includes('level') ||
    category === 'level_benefits' ||
    benefitType.includes('level') ||
    desc.includes('level')
  ) {
    return 'level_benefits';
  }

  return null;
};

const getMemberLevelRank = (member: any): number => {
  if (!member) return 0;
  const explicitLevel = Number(member.level ?? member.rank_level ?? member.Rank ?? 0) || 0;
  const levelEligible = parseInt(String(member.level_eligible ?? 0), 10) || 0;
  const referralsCount = Array.isArray(member.direct_referrals) ? member.direct_referrals.length : 0;
  return Math.min(Math.max(explicitLevel, levelEligible, referralsCount), 20);
};

const MemberOverview: React.FC = () => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isStackedLayout = useMediaQuery(theme.breakpoints.down('lg'));
  const detailSectionRef = useRef<HTMLDivElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMemberKey, setSelectedMemberKey] = useState<string | null>(null);
  const [selectedIncomeCategory, setSelectedIncomeCategory] = useState<IncomeCategoryKey>('overall');
  const [fromDate, setFromDate] = useState<string | null>(null);
  const [toDate, setToDate] = useState<string | null>(null);
  const [mobilePage, setMobilePage] = useState(1);

  const handleSelectMember = (key: string) => {
    setSelectedMemberKey(key);
    setMobilePage(1);
    if (isStackedLayout && detailSectionRef.current) {
      setTimeout(() => {
        detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  useEffect(() => {
    setMobilePage(1);
  }, [selectedIncomeCategory, fromDate, toDate]);

  const {
    data: allMembers = [],
    isLoading: isMembersLoading,
    isError: isMembersError,
    error: membersError,
  } = useGetAllMembersDetails();
  const { data: allTransactions = [], isLoading: isTxLoading } = useGetAllTransactionDetails();
  const { data: dailyPayouts = [], isLoading: isDailyLoading } = useGetAllDailyPayouts();
  const { data: roiBenefits = [], isLoading: isRoiLoading } = useGetROIBenefits();

  const isAnyIncomeLoading = isTxLoading || isDailyLoading || isRoiLoading;

  // Strictly filter for Active Members (matching BMS ActiveMembers logic, excluding ADMIN/ADMIN_01)
  const activeMembers = useMemo(() => {
    if (!Array.isArray(allMembers)) return [];
    return allMembers.filter((m: any) => {
      const role = String(m.role || '').toUpperCase();
      const status = String(m.status || '').trim().toLowerCase();
      return role !== 'ADMIN' && role !== 'ADMIN_01' && status === 'active';
    });
  }, [allMembers]);

  // Quick lookup map for sponsor/upline resolution
  const memberMap = useMemo(() => {
    const map = new Map<string, any>();
    (allMembers || []).forEach((m: any) => {
      if (m.Member_id) map.set(String(m.Member_id).trim(), m);
      if (m.member_id) map.set(String(m.member_id).trim(), m);
      if (m.member_code) map.set(String(m.member_code).trim(), m);
      if (m.mobileno) map.set(String(m.mobileno).trim(), m);
    });
    return map;
  }, [allMembers]);

  // Search filter on active members
  const filteredMembers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return activeMembers;
    return activeMembers.filter((m: any) => {
      const name = String(m.Name || m.name || '').toLowerCase();
      const id = String(m.Member_id || m.member_id || '').toLowerCase();
      const code = String(m.member_code || '').toLowerCase();
      const phone = String(m.mobileno || m.contactno || '').toLowerCase();
      return name.includes(q) || id.includes(q) || code.includes(q) || phone.includes(q);
    });
  }, [activeMembers, searchQuery]);

  // Auto-select first active member on load
  useEffect(() => {
    if (!selectedMemberKey && activeMembers.length > 0) {
      const first = activeMembers[0];
      setSelectedMemberKey(String(first.Member_id || first.member_id || first.member_code));
    }
  }, [activeMembers, selectedMemberKey]);

  const selectedMember = useMemo(() => {
    if (!selectedMemberKey) return null;
    return (
      activeMembers.find(
        (m: any) =>
          String(m.Member_id || '') === selectedMemberKey ||
          String(m.member_id || '') === selectedMemberKey ||
          String(m.member_code || '') === selectedMemberKey
      ) || null
    );
  }, [activeMembers, selectedMemberKey]);

  // Build upline chain up to 10 levels from memberMap
  const resolvedUplines = useMemo(() => {
    if (!selectedMember) return [];
    const chain: any[] = [];
    const visited = new Set<string>();
    let currentSponsorId = String(
      selectedMember.Sponsor_code || selectedMember.sponsor_id || selectedMember.introducer || ''
    ).trim();
    let lvl = 1;

    while (currentSponsorId && lvl <= 10 && !visited.has(currentSponsorId)) {
      visited.add(currentSponsorId);
      const sponsorObj = memberMap.get(currentSponsorId);
      if (!sponsorObj) break;
      chain.push({
        level: lvl,
        id: sponsorObj.Member_id || sponsorObj.member_id,
        member_code: sponsorObj.member_code || sponsorObj.Member_id,
        name: sponsorObj.Name || sponsorObj.name || 'Unknown',
        rank_level: getMemberLevelRank(sponsorObj),
        status: sponsorObj.status,
      });
      currentSponsorId = String(
        sponsorObj.Sponsor_code || sponsorObj.sponsor_id || sponsorObj.introducer || ''
      ).trim();
      lvl++;
    }
    return chain;
  }, [selectedMember, memberMap]);

  // All IDs belonging to the selected member for transaction matching
  const selectedMemberIds = useMemo(() => {
    const ids = new Set<string>();
    if (!selectedMember) return ids;
    if (selectedMember.Member_id) ids.add(String(selectedMember.Member_id).trim());
    if (selectedMember.member_id) ids.add(String(selectedMember.member_id).trim());
    if (selectedMember.member_code) ids.add(String(selectedMember.member_code).trim());
    if (selectedMember.mobileno) ids.add(String(selectedMember.mobileno).trim());
    return ids;
  }, [selectedMember]);

  // Merge all BMS income records (allTransactions + dailyPayouts + roiBenefits) deduplicated by transaction_id / _id
  const mergedIncomePool = useMemo(() => {
    const seen = new Set<string>();
    const combined: { tx: any; sourceHint?: IncomeCategoryKey }[] = [];

    const pushUnique = (list: any[], sourceHint?: IncomeCategoryKey) => {
      if (!Array.isArray(list)) return;
      list.forEach((tx: any, idx: number) => {
        if (!tx || typeof tx !== 'object') return;
        const uniqueKey = String(
          tx.transaction_id || tx._id || `${sourceHint || 'tx'}-${tx.member_id}-${tx.createdAt || tx.date}-${idx}`
        );
        if (seen.has(uniqueKey)) return;
        seen.add(uniqueKey);
        combined.push({ tx, sourceHint });
      });
    };

    // Prioritize dedicated endpoints first, then general transactions
    pushUnique(Array.isArray(dailyPayouts) ? dailyPayouts : [], 'daily_roi');
    pushUnique(Array.isArray(roiBenefits) ? roiBenefits : [], 'roi_benefits');
    pushUnique(Array.isArray(allTransactions) ? allTransactions : []);

    return combined;
  }, [allTransactions, dailyPayouts, roiBenefits]);

  // Extract, date-filter, and classify all income transactions for the selected member
  const memberIncomeData = useMemo(() => {
    const buckets: Record<Exclude<IncomeCategoryKey, 'overall'>, any[]> = {
      daily_roi: [],
      roi_benefits: [],
      level_benefits: [],
      referral_benefits: [],
    };
    const totals: Record<IncomeCategoryKey, number> = {
      overall: 0,
      daily_roi: 0,
      roi_benefits: 0,
      level_benefits: 0,
      referral_benefits: 0,
    };

    if (!selectedMember) {
      return { buckets, totals, overallList: [] };
    }

    const overallList: any[] = [];

    const fromBound = fromDate ? parseAnyDate(fromDate) : null;
    if (fromBound) fromBound.setHours(0, 0, 0, 0);
    const toBound = toDate ? parseAnyDate(toDate) : null;
    if (toBound) toBound.setHours(23, 59, 59, 999);

    mergedIncomePool.forEach(({ tx, sourceHint }) => {
      const txMemberId = String(tx.member_id || tx.related_member_id || '').trim();
      if (!selectedMemberIds.has(txMemberId)) return;

      if (fromBound || toBound) {
        const txDate = parseAnyDate(tx.transaction_date || tx.date || tx.createdAt);
        if (!txDate) return;
        if (fromBound && txDate < fromBound) return;
        if (toBound && txDate > toBound) return;
      }

      const category = classifyIncomeTransaction(tx, sourceHint);
      if (!category || category === 'overall') return;

      const amt = extractTransactionAmount(tx);
      if (amt <= 0) return;

      const enrichedTx = {
        ...tx,
        _computedCategory: category,
        _computedAmount: amt,
      };

      buckets[category].push(enrichedTx);
      totals[category] += amt;
      totals.overall += amt;
      overallList.push(enrichedTx);
    });

    const sortDesc = (a: any, b: any) => {
      const da = new Date(a.createdAt || a.transaction_date || a.date || 0).getTime();
      const db = new Date(b.createdAt || b.transaction_date || b.date || 0).getTime();
      return db - da;
    };

    overallList.sort(sortDesc);
    Object.values(buckets).forEach((arr) => arr.sort(sortDesc));

    return { buckets, totals, overallList };
  }, [selectedMember, selectedMemberIds, mergedIncomePool, fromDate, toDate]);

  const displayedTransactions = useMemo(() => {
    if (selectedIncomeCategory === 'overall') {
      return memberIncomeData.overallList;
    }
    return memberIncomeData.buckets[selectedIncomeCategory] || [];
  }, [selectedIncomeCategory, memberIncomeData]);

  const currentConsolidatedAmount = memberIncomeData.totals[selectedIncomeCategory] || 0;

  const selectedCategoryLabel =
    INCOME_CATEGORY_OPTIONS.find((opt) => opt.value === selectedIncomeCategory)?.label ||
    'Overall Income';

  // Keyboard navigation inside active members list
  const handleListKeyDown = (e: KeyboardEvent<HTMLDivElement>, index: number) => {
    if (e.key === 'ArrowDown' && index < filteredMembers.length - 1) {
      e.preventDefault();
      const nextMember = filteredMembers[index + 1];
      const nextKey = String(nextMember.Member_id || nextMember.member_id || nextMember.member_code);
      document.getElementById(`member-overview-item-${nextKey}`)?.focus();
    } else if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      const prevMember = filteredMembers[index - 1];
      const prevKey = String(prevMember.Member_id || prevMember.member_id || prevMember.member_code);
      document.getElementById(`member-overview-item-${prevKey}`)?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const targetMember = filteredMembers[index];
      const targetKey = String(
        targetMember.Member_id || targetMember.member_id || targetMember.member_code
      );
      handleSelectMember(targetKey);
    }
  };

  // Total package volume across active members
  const totalPackageVolume = useMemo(
    () =>
      activeMembers.reduce(
        (acc: number, m: any) => acc + (Number(m.package_value || m.amount || 0) || 0),
        0
      ),
    [activeMembers]
  );

  const columns: TableColumn<any>[] = [
    {
      name: '#',
      selector: (_row, index) => (index ?? 0) + 1,
      width: '55px',
      center: true,
    },
    {
      name: 'Date',
      selector: (row) => row.transaction_date || row.date || row.createdAt || '',
      sortable: true,
      minWidth: '125px',
      cell: (row) => (
        <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.82rem', fontWeight: 500 }}>
          {getFormattedDate(row.transaction_date || row.date || row.createdAt)}
        </Typography>
      ),
    },
    {
      name: 'Transaction ID',
      selector: (row) => row.transaction_id || '',
      minWidth: '165px',
      wrap: true,
      cell: (row) => (
        <Typography
          variant="caption"
          sx={{ fontFamily: 'monospace', fontWeight: 600, color: '#0f172a', wordBreak: 'break-all' }}
        >
          {row.transaction_id || '-'}
        </Typography>
      ),
    },
    {
      name: 'Category',
      selector: (row) => row._computedCategory,
      minWidth: '145px',
      cell: (row) => {
        const cat = row._computedCategory as IncomeCategoryKey;
        const cfg = INCOME_CATEGORY_BADGE_CONFIG[cat] || {
          label: row.transaction_type || 'Income',
          bg: '#f1f5f9',
          color: '#475569',
        };
        return (
          <Chip
            label={cfg.label}
            size="small"
            sx={{
              bgcolor: cfg.bg,
              color: cfg.color,
              fontWeight: 700,
              fontSize: '0.72rem',
            }}
          />
        );
      },
    },
    {
      name: 'Description',
      selector: (row) => row.description || '',
      minWidth: '240px',
      wrap: true,
      cell: (row) => (
        <Typography variant="body2" sx={{ color: '#334155', fontSize: '0.82rem', py: 0.5 }}>
          {row.description || '-'}
        </Typography>
      ),
    },
    {
      name: 'Amount',
      selector: (row) => row._computedAmount,
      sortable: true,
      right: true,
      minWidth: '115px',
      cell: (row) => (
        <Typography sx={{ fontWeight: 800, color: '#15803d', fontSize: '0.9rem' }}>
          ₹{Number(row._computedAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </Typography>
      ),
    },
    {
      name: 'Status',
      selector: (row) => row.status || 'Completed',
      center: true,
      width: '110px',
      cell: (row) => (
        <Chip
          label={row.status || 'Completed'}
          size="small"
          color="success"
          variant="outlined"
          sx={{ fontWeight: 700, fontSize: '0.72rem' }}
        />
      ),
    },
  ];

  if (isMembersLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '70vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box
      sx={{
        p: { xs: 1.25, sm: 2, md: 3 },
        mt: { xs: 4, sm: 9, md: 10 },
        bgcolor: '#f8fafc',
        minHeight: '100vh',
        maxWidth: '100%',
        overflowX: 'hidden',
      }}
    >
      {/* Top Header */}
      <Box sx={{ mb: { xs: 2, sm: 3 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          <TrendingUpIcon sx={{ color: '#0a2558', fontSize: { xs: 24, sm: 30 } }} />
          <Typography
            variant="h4"
            sx={{
              fontWeight: 800,
              color: '#1e293b',
              fontSize: { xs: '1.25rem', sm: '1.6rem', md: '1.8rem' },
              letterSpacing: '-0.02em',
            }}
          >
            Member Overview
          </Typography>
        </Box>
        <Typography variant="body2" sx={{ color: '#64748b', fontSize: { xs: '0.8rem', sm: '0.875rem' } }}>
          Select any active member to inspect their level rank, upline members, and filtered income totals on a single page.
        </Typography>
      </Box>

      {isMembersError && (
        <Alert severity="error" sx={{ mb: 3, borderRadius: '12px' }}>
          Failed to load active members: {(membersError as any)?.message || 'Please check server connection or login session.'}
        </Alert>
      )}

      {/* Network Summary Strip */}
      <Grid container spacing={{ xs: 1.5, sm: 2 }} sx={{ mb: { xs: 2, sm: 3 } }}>
        <Grid item xs={6} sm={6} md={4}>
          <Card sx={{ borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)', height: '100%' }}>
            <CardContent sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.2, sm: 2 }, p: { xs: 1.5, sm: 2 }, '&:last-child': { pb: { xs: 1.5, sm: 2 } } }}>
              <Avatar sx={{ bgcolor: '#e0f2fe', color: '#0284c7', width: { xs: 36, sm: 46 }, height: { xs: 36, sm: 46 }, flexShrink: 0 }}>
                <GroupIcon sx={{ fontSize: { xs: 20, sm: 24 } }} />
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: { xs: '0.65rem', sm: '0.75rem' }, display: 'block', lineHeight: 1.2 }}>
                  Active Members
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', fontSize: { xs: '1.15rem', sm: '1.5rem' }, mt: 0.2 }}>
                  {activeMembers.length}
                </Typography>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={6} sm={6} md={4}>
          <Card sx={{ borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)', height: '100%' }}>
            <CardContent sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.2, sm: 2 }, p: { xs: 1.5, sm: 2 }, '&:last-child': { pb: { xs: 1.5, sm: 2 } } }}>
              <Avatar sx={{ bgcolor: '#ede9fe', color: '#6d28d9', width: { xs: 36, sm: 46 }, height: { xs: 36, sm: 46 }, flexShrink: 0 }}>
                <AccountBalanceWalletIcon sx={{ fontSize: { xs: 20, sm: 24 } }} />
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: { xs: '0.65rem', sm: '0.75rem' }, display: 'block', lineHeight: 1.2 }}>
                  Total Package Vol.
                </Typography>
                <Typography variant="h5" noWrap sx={{ fontWeight: 800, color: '#6d28d9', fontSize: { xs: '1.05rem', sm: '1.5rem' }, mt: 0.2 }}>
                  ₹{totalPackageVolume.toLocaleString('en-IN')}
                </Typography>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card sx={{ borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
            <CardContent sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.5, sm: 2 }, p: { xs: 1.5, sm: 2 }, '&:last-child': { pb: { xs: 1.5, sm: 2 } } }}>
              <Avatar sx={{ bgcolor: '#dcfce7', color: '#15803d', width: { xs: 38, sm: 46 }, height: { xs: 38, sm: 46 }, flexShrink: 0 }}>
                <StorefrontIcon sx={{ fontSize: { xs: 20, sm: 24 } }} />
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: { xs: '0.65rem', sm: '0.75rem' }, display: 'block' }}>
                  Selected Member
                </Typography>
                <Typography variant="h6" noWrap sx={{ fontWeight: 800, color: '#0f172a', fontSize: { xs: '1rem', sm: '1.25rem' } }}>
                  {selectedMember ? `${selectedMember.Name || selectedMember.name}` : 'None Selected'}
                </Typography>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Main Master-Detail Single-Page Split Grid */}
      <Grid container spacing={2.5} alignItems="flex-start">
        {/* LEFT PANEL: Active Members List */}
        <Grid item xs={12} lg={4}>
          <Card
            sx={{
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
              overflow: 'hidden',
            }}
          >
            <Box sx={{ p: 2, bgcolor: '#0a2558', color: '#ffffff' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                Active Members ({filteredMembers.length})
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                Click or use arrow keys to inspect member
              </Typography>
            </Box>

            <Box sx={{ p: 1.5, borderBottom: '1px solid #e2e8f0', bgcolor: '#ffffff' }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search by Name, Code, ID, Phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ color: '#64748b', fontSize: 20 }} />
                    </InputAdornment>
                  ),
                }}
              />
            </Box>

            <Box
              role="listbox"
              aria-label="Active Members List"
              sx={{
                maxHeight: { xs: '340px', lg: '680px' },
                overflowY: 'auto',
                p: 1.2,
                bgcolor: '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
              }}
            >
              {filteredMembers.length === 0 ? (
                <Typography variant="body2" sx={{ color: '#64748b', textAlign: 'center', py: 4 }}>
                  No active members match your search.
                </Typography>
              ) : (
                filteredMembers.map((member: any, idx: number) => {
                  const mKey = String(member.Member_id || member.member_id || member.member_code);
                  const isSelected = selectedMemberKey === mKey;
                  const mLevel = getMemberLevelRank(member);
                  const pkg = Number(member.package_value || member.amount || 0);

                  return (
                    <Paper
                      id={`member-overview-item-${mKey}`}
                      key={mKey}
                      role="option"
                      aria-selected={isSelected}
                      tabIndex={0}
                      onClick={() => handleSelectMember(mKey)}
                      onKeyDown={(e) => handleListKeyDown(e, idx)}
                      elevation={0}
                      sx={{
                        p: 1.6,
                        borderRadius: '12px',
                        cursor: 'pointer',
                        border: isSelected ? '2px solid #FE8001' : '1px solid #e2e8f0',
                        bgcolor: isSelected ? '#fff7ed' : '#ffffff',
                        transition: 'all 0.15s ease',
                        outline: 'none',
                        '&:hover': {
                          borderColor: isSelected ? '#FE8001' : '#94a3b8',
                          bgcolor: isSelected ? '#fff7ed' : '#f1f5f9',
                        },
                        '&:focus-visible': {
                          boxShadow: '0 0 0 3px rgba(254, 128, 1, 0.35)',
                        },
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography
                            variant="subtitle2"
                            noWrap
                            sx={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}
                          >
                            {member.Name || member.name || 'Unnamed Member'}
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontWeight: 600 }}>
                            ID: <span style={{ color: '#0284c7' }}>{member.Member_id}</span>
                            {member.member_code ? ` • Code: ${member.member_code}` : ''}
                          </Typography>
                        </Box>
                        <Chip
                          label={`Lvl ${mLevel}`}
                          size="small"
                          sx={{
                            fontWeight: 700,
                            fontSize: '0.7rem',
                            bgcolor: '#ede9fe',
                            color: '#6d28d9',
                            height: '22px',
                          }}
                        />
                      </Box>

                      <Box
                        sx={{
                          mt: 1.2,
                          pt: 1,
                          borderTop: '1px dashed #e2e8f0',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <Typography variant="caption" sx={{ color: '#475569', fontWeight: 700 }}>
                          Pkg: ₹{pkg.toLocaleString('en-IN')}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>
                          Sponsor: {member.Sponsor_code || member.sponsor_id || 'Root'}
                        </Typography>
                      </Box>
                    </Paper>
                  );
                })
              )}
            </Box>
          </Card>
        </Grid>

        {/* RIGHT PANEL: Selected Member Details & Income Breakdown */}
        <Grid
          item
          xs={12}
          lg={8}
          ref={detailSectionRef}
          sx={{ scrollMarginTop: { xs: '72px', sm: '84px' } }}
        >
          {!selectedMember ? (
            <Card sx={{ borderRadius: '16px', p: 6, textAlign: 'center', border: '1px solid #e2e8f0' }}>
              <Typography variant="h6" sx={{ color: '#475569', fontWeight: 700 }}>
                Select an Active Member
              </Typography>
              <Typography variant="body2" sx={{ color: '#94a3b8', mt: 0.5 }}>
                Click any member from the left list to view level rank, uplines, and income breakdown.
              </Typography>
            </Card>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
              {/* 1. Member Core Info, Rank & Wallets */}
              <Card
                sx={{
                  borderRadius: '16px',
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
                }}
              >
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Box
                    sx={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 2,
                      pb: 2,
                      borderBottom: '1px solid #f1f5f9',
                    }}
                  >
                    <Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, flexWrap: 'wrap' }}>
                        <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', fontSize: { xs: '1.15rem', sm: '1.5rem' }, wordBreak: 'break-word' }}>
                          {selectedMember.Name || selectedMember.name}
                        </Typography>
                        <Chip
                          label="Active"
                          size="small"
                          color="success"
                          sx={{ fontWeight: 700, fontSize: '0.75rem' }}
                        />
                      </Box>
                      <Typography variant="body2" sx={{ color: '#64748b', mt: 0.4, fontSize: { xs: '0.78rem', sm: '0.875rem' }, wordBreak: 'break-word' }}>
                        Member ID: <strong>{selectedMember.Member_id}</strong>
                        {selectedMember.member_code ? (
                          <>
                            {' '}
                            | Code: <strong>{selectedMember.member_code}</strong>
                          </>
                        ) : null}{' '}
                        | Joined: <strong>{getFormattedDate(selectedMember.Date_of_joining || selectedMember.createdAt)}</strong>
                      </Typography>
                    </Box>

                    <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                      <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                        Active Package
                      </Typography>
                      <Typography variant="h6" sx={{ fontWeight: 800, color: '#0a2558', fontSize: { xs: '1.05rem', sm: '1.25rem' } }}>
                        ₹{Number(selectedMember.package_value || selectedMember.amount || 0).toLocaleString('en-IN')}
                      </Typography>
                    </Box>
                  </Box>

                  {/* Metrics Grid: Level Rank, Direct Referrals, Earning Wallet, Total Wallet */}
                  <Grid container spacing={{ xs: 1.2, sm: 2 }} sx={{ mt: 1 }}>
                    <Grid item xs={6} sm={3}>
                      <Box sx={{ p: { xs: 1.2, sm: 1.5 }, borderRadius: '12px', bgcolor: '#f5f3ff', border: '1px solid #ddd6fe', height: '100%' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <EmojiEventsIcon sx={{ fontSize: { xs: 15, sm: 18 }, color: '#7c3aed' }} />
                          <Typography variant="caption" sx={{ fontWeight: 700, color: '#5b21b6', fontSize: { xs: '0.65rem', sm: '0.75rem' } }}>
                            LEVEL RANK
                          </Typography>
                        </Box>
                        <Typography variant="h6" sx={{ fontWeight: 800, color: '#6d28d9', mt: 0.5, fontSize: { xs: '1rem', sm: '1.25rem' } }}>
                          Level {getMemberLevelRank(selectedMember)}
                        </Typography>
                      </Box>
                    </Grid>

                    <Grid item xs={6} sm={3}>
                      <Box sx={{ p: { xs: 1.2, sm: 1.5 }, borderRadius: '12px', bgcolor: '#fffbeb', border: '1px solid #fde68a', height: '100%' }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#92400e', fontSize: { xs: '0.65rem', sm: '0.75rem' }, display: 'block' }}>
                          DIRECT REFERRALS
                        </Typography>
                        <Typography variant="h6" sx={{ fontWeight: 800, color: '#b45309', mt: 0.5, fontSize: { xs: '1rem', sm: '1.25rem' } }}>
                          {Array.isArray(selectedMember.direct_referrals) ? selectedMember.direct_referrals.length : 0}
                        </Typography>
                      </Box>
                    </Grid>

                    <Grid item xs={6} sm={3}>
                      <Box sx={{ p: { xs: 1.2, sm: 1.5 }, borderRadius: '12px', bgcolor: '#f0fdf4', border: '1px solid #bbf7d0', height: '100%' }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#166534', fontSize: { xs: '0.65rem', sm: '0.75rem' }, display: 'block' }}>
                          EARNING WALLET
                        </Typography>
                        <Typography variant="h6" noWrap sx={{ fontWeight: 800, color: '#15803d', mt: 0.5, fontSize: { xs: '1rem', sm: '1.25rem' } }}>
                          ₹{Number(selectedMember.earning_wallet || 0).toLocaleString('en-IN')}
                        </Typography>
                      </Box>
                    </Grid>

                    <Grid item xs={6} sm={3}>
                      <Box sx={{ p: { xs: 1.2, sm: 1.5 }, borderRadius: '12px', bgcolor: '#f0f9ff', border: '1px solid #bae6fd', height: '100%' }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#075985', fontSize: { xs: '0.65rem', sm: '0.75rem' }, display: 'block' }}>
                          WALLET BALANCE
                        </Typography>
                        <Typography variant="h6" noWrap sx={{ fontWeight: 800, color: '#0284c7', mt: 0.5, fontSize: { xs: '1rem', sm: '1.25rem' } }}>
                          ₹{Number(selectedMember.vendor_wallet ?? selectedMember.wallet_balance ?? 0).toLocaleString('en-IN')}
                        </Typography>
                      </Box>
                    </Grid>
                  </Grid>

                  {/* 2. Upline Members Chain */}
                  <Box sx={{ mt: 3, pt: 2, borderTop: '1px solid #f1f5f9' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                      <AccountTreeIcon sx={{ color: '#0284c7', fontSize: 20 }} />
                      <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#1e293b' }}>
                        Upline Members Hierarchy ({resolvedUplines.length})
                      </Typography>
                    </Box>

                    {resolvedUplines.length === 0 ? (
                      <Typography variant="body2" sx={{ color: '#94a3b8', fontStyle: 'italic' }}>
                        No upline members assigned (Top-level / Root Member).
                      </Typography>
                    ) : (
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
                        {resolvedUplines.map((up: any, i: number) => (
                          <React.Fragment key={`${up.id}-${up.level}`}>
                            <Paper
                              elevation={0}
                              sx={{
                                px: 1.5,
                                py: 0.8,
                                borderRadius: '10px',
                                bgcolor: i === 0 ? '#eff6ff' : '#f8fafc',
                                border: i === 0 ? '1px solid #93c5fd' : '1px solid #e2e8f0',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                              }}
                            >
                              <Chip
                                label={`L${up.level}`}
                                size="small"
                                sx={{
                                  height: '20px',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  bgcolor: i === 0 ? '#0284c7' : '#475569',
                                  color: '#ffffff',
                                }}
                              />
                              <Box>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#0f172a', display: 'block', lineHeight: 1.2 }}>
                                  {up.name}
                                </Typography>
                                <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.7rem' }}>
                                  {up.member_code || up.id} • Level {up.rank_level}
                                </Typography>
                              </Box>
                            </Paper>
                            {i < resolvedUplines.length - 1 && (
                              <ArrowForwardIcon sx={{ fontSize: 16, color: '#94a3b8' }} />
                            )}
                          </React.Fragment>
                        ))}
                      </Box>
                    )}
                  </Box>
                </CardContent>
              </Card>

              {/* 3. Income Details Dropdown + Date Filter + Consolidated Total Amount + Ledger Table */}
              <Card
                sx={{
                  borderRadius: '16px',
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
                }}
              >
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  {/* Controls Row */}
                  <Box
                    sx={{
                      display: 'flex',
                      flexDirection: { xs: 'column', sm: 'row' },
                      justifyContent: 'space-between',
                      alignItems: { xs: 'stretch', sm: 'center' },
                      gap: 2,
                      mb: 2.5,
                    }}
                  >
                    <Box>
                      <Typography variant="h6" sx={{ fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                        <PaymentsIcon sx={{ color: '#15803d' }} />
                        Income Details
                      </Typography>
                      <Typography variant="caption" sx={{ color: '#64748b' }}>
                        Filter income stream for <strong>{selectedMember.Name || selectedMember.name}</strong> without leaving this page
                      </Typography>
                    </Box>

                    <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 270 } }}>
                      <InputLabel id="income-details-select-label">Income Details</InputLabel>
                      <Select
                        labelId="income-details-select-label"
                        id="income-details-select"
                        value={selectedIncomeCategory}
                        label="Income Details"
                        onChange={(e) => setSelectedIncomeCategory(e.target.value as IncomeCategoryKey)}
                        sx={{ bgcolor: '#ffffff', fontWeight: 600 }}
                      >
                        {INCOME_CATEGORY_OPTIONS.map((opt) => (
                          <MenuItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Box>

                  {/* Date Filter Row */}
                  <Box
                    sx={{
                      display: 'flex',
                      flexDirection: { xs: 'column', sm: 'row' },
                      flexWrap: 'wrap',
                      alignItems: { xs: 'stretch', sm: 'center' },
                      gap: 1.5,
                      mb: 2.5,
                      p: { xs: 1.25, sm: 1.5 },
                      borderRadius: '12px',
                      bgcolor: '#f8fafc',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        flexDirection: { xs: 'column', sm: 'row' },
                        gap: 1.5,
                        flex: 1,
                        width: '100%',
                      }}
                    >
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <MuiDatePicker date={fromDate} setDate={(d) => setFromDate(d)} label="From Date" />
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <MuiDatePicker date={toDate} setDate={(d) => setToDate(d)} label="To Date" />
                      </Box>
                    </Box>
                    {(fromDate || toDate) && (
                      <Button
                        variant="outlined"
                        size="small"
                        onClick={() => {
                          setFromDate(null);
                          setToDate(null);
                        }}
                        sx={{
                          borderColor: '#0a2558',
                          color: '#0a2558',
                          fontWeight: 700,
                          textTransform: 'none',
                          borderRadius: '8px',
                          px: 2,
                          py: 0.8,
                          width: { xs: '100%', sm: 'auto' },
                        }}
                      >
                        Reset Dates
                      </Button>
                    )}
                  </Box>

                  {/* Consolidated Total Amount Banner */}
                  <Box
                    sx={{
                      p: { xs: 2, sm: 2.5 },
                      borderRadius: '14px',
                      background: 'linear-gradient(135deg, #0a2558 0%, #1e3a8a 100%)',
                      color: '#ffffff',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 1.5,
                      mb: 2.5,
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        variant="caption"
                        sx={{ color: 'rgba(255,255,255,0.8)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: { xs: '0.68rem', sm: '0.75rem' }, display: 'block' }}
                      >
                        Total Amount — {selectedCategoryLabel}
                      </Typography>
                      <Typography variant="h4" sx={{ fontWeight: 900, color: '#4ade80', mt: 0.4, fontSize: { xs: '1.5rem', sm: '2.125rem' }, wordBreak: 'break-word' }}>
                        ₹{currentConsolidatedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </Typography>
                    </Box>
                    <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                      <Chip
                        icon={<ReceiptLongIcon sx={{ color: '#ffffff !important', fontSize: 16 }} />}
                        label={`${displayedTransactions.length} Transactions`}
                        size={isMobile ? 'small' : 'medium'}
                        sx={{ bgcolor: 'rgba(255,255,255,0.16)', color: '#ffffff', fontWeight: 700 }}
                      />
                    </Box>
                  </Box>

                  {/* Quick Breakdown Summary Grid */}
                  <Grid container spacing={1.5} sx={{ mb: 3 }}>
                    {[
                      { key: 'daily_roi' as IncomeCategoryKey, title: 'Daily ROI', color: '#0369a1', bg: '#f0f9ff' },
                      { key: 'roi_benefits' as IncomeCategoryKey, title: 'ROI Benefits', color: '#b45309', bg: '#fffbeb' },
                      { key: 'level_benefits' as IncomeCategoryKey, title: 'Level Benefits', color: '#6d28d9', bg: '#f5f3ff' },
                      { key: 'referral_benefits' as IncomeCategoryKey, title: 'Referral Benefits', color: '#15803d', bg: '#f0fdf4' },
                    ].map((item) => {
                      const isActiveCard = selectedIncomeCategory === item.key;
                      return (
                        <Grid item xs={6} sm={3} key={item.key}>
                          <Paper
                            elevation={0}
                            onClick={() => setSelectedIncomeCategory(item.key)}
                            sx={{
                              p: { xs: 1.2, sm: 1.4 },
                              borderRadius: '10px',
                              cursor: 'pointer',
                              bgcolor: item.bg,
                              border: isActiveCard ? `2px solid ${item.color}` : '1px solid #e2e8f0',
                              transition: 'all 0.15s ease',
                              '&:hover': { borderColor: item.color },
                            }}
                          >
                            <Typography variant="caption" sx={{ color: '#475569', fontWeight: 700, display: 'block', fontSize: { xs: '0.68rem', sm: '0.75rem' } }}>
                              {item.title}
                            </Typography>
                            <Typography variant="subtitle1" noWrap sx={{ fontWeight: 800, color: item.color, mt: 0.3, fontSize: { xs: '0.92rem', sm: '1rem' } }}>
                              ₹{(memberIncomeData.totals[item.key] || 0).toLocaleString('en-IN')}
                            </Typography>
                          </Paper>
                        </Grid>
                      );
                    })}
                  </Grid>

                  <Divider sx={{ mb: 2 }} />

                  {/* Ledger DataTable (Desktop/Tablet) or Card List (Mobile) */}
                  {isAnyIncomeLoading ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
                      <CircularProgress size={28} />
                    </Box>
                  ) : isMobile ? (
                    displayedTransactions.length === 0 ? (
                      <Typography variant="body2" sx={{ py: 4, textAlign: 'center', color: '#64748b' }}>
                        No {selectedCategoryLabel.toLowerCase()} transactions recorded for this member.
                      </Typography>
                    ) : (
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                        {displayedTransactions
                          .slice((mobilePage - 1) * 10, mobilePage * 10)
                          .map((row: any, idx: number) => {
                            const cat = row._computedCategory as IncomeCategoryKey;
                            const cfg = INCOME_CATEGORY_BADGE_CONFIG[cat] || {
                              label: row.transaction_type || 'Income',
                              bg: '#f1f5f9',
                              color: '#475569',
                            };
                            const rowKey = row.transaction_id || row._id || `${mobilePage}-${idx}`;
                            return (
                              <Paper
                                key={rowKey}
                                elevation={0}
                                sx={{
                                  p: 1.5,
                                  borderRadius: '12px',
                                  border: '1px solid #e2e8f0',
                                  bgcolor: '#ffffff',
                                }}
                              >
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 0.8 }}>
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                                    <Chip
                                      label={cfg.label}
                                      size="small"
                                      sx={{
                                        bgcolor: cfg.bg,
                                        color: cfg.color,
                                        fontWeight: 700,
                                        fontSize: '0.68rem',
                                        height: '22px',
                                      }}
                                    />
                                    <Chip
                                      label={row.status || 'Completed'}
                                      size="small"
                                      color="success"
                                      variant="outlined"
                                      sx={{ fontWeight: 700, fontSize: '0.66rem', height: '20px' }}
                                    />
                                  </Box>
                                  <Typography sx={{ fontWeight: 800, color: '#15803d', fontSize: '0.95rem', flexShrink: 0 }}>
                                    ₹{Number(row._computedAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                  </Typography>
                                </Box>

                                <Typography variant="body2" sx={{ color: '#334155', fontSize: '0.8rem', mb: 0.8, wordBreak: 'break-word' }}>
                                  {row.description || '-'}
                                </Typography>

                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 0.5, pt: 0.8, borderTop: '1px dashed #e2e8f0' }}>
                                  <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>
                                    {getFormattedDate(row.transaction_date || row.date || row.createdAt)}
                                  </Typography>
                                  <Typography variant="caption" sx={{ fontFamily: 'monospace', color: '#475569', fontSize: '0.68rem', wordBreak: 'break-all' }}>
                                    {row.transaction_id || '-'}
                                  </Typography>
                                </Box>
                              </Paper>
                            );
                          })}

                        {displayedTransactions.length > 10 && (
                          <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1.5 }}>
                            <Pagination
                              count={Math.ceil(displayedTransactions.length / 10)}
                              page={mobilePage}
                              onChange={(_, page) => setMobilePage(page)}
                              color="primary"
                              size="small"
                              siblingCount={0}
                            />
                          </Box>
                        )}
                      </Box>
                    )
                  ) : (
                    <Box sx={{ width: '100%', overflowX: 'auto' }}>
                      <DataTable
                        columns={columns}
                        data={displayedTransactions}
                        customStyles={DASHBOARD_CUTSOM_STYLE}
                        pagination
                        paginationPerPage={10}
                        paginationRowsPerPageOptions={[10, 25, 50]}
                        highlightOnHover
                        responsive
                        noDataComponent={
                          <Typography variant="body2" sx={{ py: 4, color: '#64748b' }}>
                            No {selectedCategoryLabel.toLowerCase()} transactions recorded for this member.
                          </Typography>
                        }
                      />
                    </Box>
                  )}
                </CardContent>
              </Card>
            </Box>
          )}
        </Grid>
      </Grid>
    </Box>
  );
};

export default MemberOverview;
