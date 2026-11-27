import type { UnitType } from '../server/types';

export interface DirectoryUnit {
  id: string; hospitalId: string; branchId: string; slug: string; name: string; nameBn: string;
  branch: string; branchBn: string; area: string; areaBn: string; type: UnitType;
  capacity: number | null; installed: number | null; ownership: 'Private' | 'Public' | 'Nonprofit';
  emergency: boolean; color: string; initialReady: number | null; initialAge: number;
  initialStatus: 'open' | 'closed'; initialMode: 'MANUAL' | 'API'; verifiedOn: string;
  dailyTariff: number | null; deposit: number | null;
}

const areas = [
  ['Dhanmondi', 'ধানমন্ডি'], ['Gulshan', 'গুলশান'], ['Mirpur', 'মিরপুর'],
  ['Uttara', 'উত্তরা'], ['Mohammadpur', 'মোহাম্মদপুর'],
];

// All institution names, capacities, and prices below are invented test fixtures.
// No phone numbers, street addresses, or map pins are manufactured.
const entries: [string, string, UnitType, number, number | null, number, string][] = [
  ['Palm Grove Hospital', 'পাম গ্রোভ হাসপাতাল', 'Adult ICU', 0, 4, 3, 'pink'],
  ['Orchid Park Medical', 'অর্কিড পার্ক মেডিকেল', 'NICU', 1, 2, 5, 'lavender'],
  ['Littleleaf Hospital', 'লিটললিফ হাসপাতাল', 'PICU', 3, 3, 4, 'lilac'],
  ['Amber Heart Centre', 'অ্যাম্বার হার্ট সেন্টার', 'CCU', 2, 5, 2, 'yellow'],
  ['Eastbank Hospital', 'ইস্টব্যাংক হাসপাতাল', 'HDU', 4, 1, 6, 'stone'],
  ['Riverbend Medical', 'রিভারবেন্ড মেডিকেল', 'Adult ICU', 2, 2, 8, 'pink'],
  ['Meadow Bloom Clinic', 'মেডো ব্লুম ক্লিনিক', 'NICU', 0, 1, 7, 'lavender'],
  ['Bright Nest Medical', 'ব্রাইট নেস্ট মেডিকেল', 'PICU', 1, 0, 3, 'white'],
  ['Sunfield Hospital', 'সানফিল্ড হাসপাতাল', 'CCU', 3, 3, 5, 'yellow'],
  ['Willow Gate Medical', 'উইলো গেট মেডিকেল', 'Ward', 4, 2, 9, 'white'],
  ['Maple Court Hospital', 'ম্যাপল কোর্ট হাসপাতাল', 'Adult ICU', 3, 0, 7, 'white'],
  ['Shapla Grove Clinic', 'শাপলা গ্রোভ ক্লিনিক', 'NICU', 2, 2, 6, 'white'],
  ['Cloverbridge Medical', 'ক্লোভারব্রিজ মেডিকেল', 'PICU', 4, 1, 10, 'lilac'],
  ['Silverline Heart Clinic', 'সিলভারলাইন হার্ট ক্লিনিক', 'CCU', 0, 1, 40, 'pale'],
  ['Parkview Terrace', 'পার্কভিউ টেরেস', 'Cabin', 1, null, 0, 'stone'],
  ['Northfern Hospital', 'নর্থফার্ন হাসপাতাল', 'Adult ICU', 1, null, 0, 'stone'],
  ['Lily Arch Hospital', 'লিলি আর্চ হাসপাতাল', 'NICU', 4, 2, 3, 'lavender'],
  ['Aster Vale Clinic', 'অ্যাস্টার ভেল ক্লিনিক', 'PICU', 2, 0, 2, 'white'],
  ['Goldleaf Medical', 'গোল্ডলিফ মেডিকেল', 'CCU', 0, 2, 6, 'white'],
  ['Birchway Hospital', 'বার্চওয়ে হাসপাতাল', 'HDU', 3, 0, 1, 'outline'],
];

export const DIRECTORY: DirectoryUnit[] = entries.map(([name, nameBn, type, areaIndex, initialReady, initialAge, color], index) => {
  const n = String(index + 1).padStart(2, '0');
  const [area, areaBn] = areas[areaIndex];
  return {
    id: 'unit-' + n, hospitalId: 'hospital-' + n, branchId: 'branch-' + n,
    slug: name.toLowerCase().replaceAll(' ', '-'), name, nameBn,
    branch: area + ' branch', branchBn: areaBn + ' শাখা', area, areaBn, type,
    capacity: index === 14 ? null : 8 + index % 5, installed: index === 14 ? null : 12 + index % 6,
    ownership: index % 4 === 2 ? 'Nonprofit' : index % 5 === 0 ? 'Public' : 'Private',
    emergency: index % 4 !== 1, color, initialReady, initialAge,
    initialStatus: index === 19 ? 'closed' : 'open',
    initialMode: index % 3 === 1 ? 'API' : 'MANUAL', verifiedOn: '2026-01-01',
    dailyTariff: index % 3 === 0 ? null : 6500 + 250 * index, deposit: null,
  };
});
