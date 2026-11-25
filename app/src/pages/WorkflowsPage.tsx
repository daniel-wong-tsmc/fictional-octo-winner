import {Heading, Text} from '@astryxdesign/core/Text';
import {List, ListItem} from '@astryxdesign/core/List';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Button} from '@astryxdesign/core/Button';
import {ChevronRight, Plus} from 'lucide-react';
import {OverviewFrame, OverviewSection} from '@workspace/astryx-workflows/components/WorkflowOverview';
import {StatusText, type StatusKey} from '@workspace/astryx-workflows/components/StatusText';
import {shortDate, shortDateTime} from '../dates';

/** One workflow on the Workflows page. */
export type WorkflowListRow = {
  id: number;
  name: string;
  status: StatusKey;
  /** The schedule in words, or Not scheduled. */
  schedule: string;
  /** The next run as an ISO date and time; empty when there is none. */
  nextRunAt: string;
  /** When it was created, as an ISO date and time. */
  createdAt: string;
};

/**
 * Every workflow, newest first by when it was created. Clicking a row slides that workflow's page out from the
 * right (#workflows?panel=workflow-N), the same panel Home uses; there is no separate full workflow page.
 */
export function WorkflowsPage({rows, openId}: {rows: WorkflowListRow[]; openId?: number}) {
  const sorted = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <OverviewFrame crumbs={[{label: 'Workflows'}]}>
      <HStack gap={4} hAlign="between" vAlign="center" wrap="wrap">
        <VStack gap={1}>
          <Heading level={1}>Workflows</Heading>
          <Text type="supporting">{`${rows.length} ${rows.length === 1 ? 'workflow' : 'workflows'}, newest first.`}</Text>
        </VStack>
        <Button label="New workflow" variant="primary" icon={<Icon icon={Plus} />} href="#workflow-new" />
      </HStack>
      <OverviewSection title="All workflows" description="Open one to see its schedule, who approves it and its recent runs.">
        {sorted.length ? (
          <List hasDividers edge="bleed">
            {sorted.map(w => (
              <ListItem
                key={w.id}
                label={<Text weight="medium">{w.name}</Text>}
                description={
                  <StatusText
                    status={w.status}
                    note={w.status === 'draft' ? `${w.schedule}, once turned on` : w.nextRunAt ? `${w.schedule}. Next run ${shortDateTime(w.nextRunAt)}` : w.schedule}
                  />
                }
                href={`#workflows?panel=workflow-${w.id}`}
                isSelected={w.id === openId}
                endContent={
                  <HStack gap={3} vAlign="center">
                    <Text type="supporting" hasTabularNumbers>{`Created ${shortDate(w.createdAt)}`}</Text>
                    <Icon icon={ChevronRight} color="secondary" />
                  </HStack>
                }
              />
            ))}
          </List>
        ) : (
          <EmptyState isCompact title="No workflows yet" description="Start one with New workflow." />
        )}
      </OverviewSection>
    </OverviewFrame>
  );
}
