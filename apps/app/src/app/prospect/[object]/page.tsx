'use client';

import { useParams } from 'next/navigation';
import { RecordsPage } from '@/components/records/records-page';

export default function ProspectRecordsPage() {
  const { object } = useParams<{ object: string }>();
  return <RecordsPage object={object} path={`/prospect/${object}`} />;
}
