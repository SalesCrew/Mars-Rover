import { useMemo } from 'react';
import { MarketVisitPage, type VisitQuestionnaireModule } from './MarketVisitPage';
import type { GLHistoryRun } from '../../services/fragebogenService';
import type { Market } from '../../types/market-types';

export function DeferredQuestionnairePage({ run, onClose }: { run: GLHistoryRun; onClose: () => void }) {
  const modules = useMemo<VisitQuestionnaireModule[]>(() => [...run.modules].sort((a,b) => a.order_index-b.order_index).map(module => ({
    id: module.id, name: module.name, fragebogenId: run.fragebogen_id, fragebogenName: run.fragebogen?.name,
    rules: module.rules,
    questions: [...module.questions].sort((a,b) => a.order_index-b.order_index).map(({question:q,...link}) => ({
      id: q.id, localId: link.local_id, questionInstanceId: `${run.id}:${module.id}:${q.id}`,
      type: q.type, questionText: q.question_text, instruction: q.instruction, required: link.required,
      options: q.options, images: q.images, likertScale: q.likert_scale,
      matrixRows: q.matrix_config?.rows, matrixColumns: q.matrix_config?.columns,
      numericConstraints: q.numeric_constraints, sliderConfig: q.slider_config
    }))
  })), [run]);
  const market = { id: run.market_id, name: run.market?.name || 'Markt', chain: run.market?.chain || '',
    address: run.market?.address || '', city: run.market?.city || '', postalCode: '' } as Market;
  return <MarketVisitPage market={market} modules={modules} fragebogenId={run.fragebogen_id}
    zeiterfassungActive={false} deferredRun={run} onClose={onClose} onComplete={onClose}
    onOpenVorbesteller={() => {}} onOpenVorverkauf={() => {}} onOpenProduktrechner={() => {}} />;
}
