import type { Report } from '../../../../types.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { loadMore } from '../../../helper/utils/loadMore.ts';
import { profileLink } from '../../../helper/utils/profileLink.ts';
import { DataService, LIST_PAGE_SIZE } from '../../../services/dataService.ts';
import { errorPage } from '../../templates/errorPage.ts';
import type { View } from './baseView.ts';

function reportCard(report: Report): HTMLElement {
  const { content } = report;
  const what = report.targetType === 'post' ? 'Post' : 'Comment';
  const body = content
    ? `<p class="report-text">${escapeHtml(content.text)}</p>
       <p class="report-meta">${what} by ${profileLink(content.author)} ·
         <a href="${escapeHtml(content.link)}">Open</a></p>`
    : `<p class="report-text">This ${what.toLowerCase()} no longer exists.</p>`;

  const card = elementCreate({
    elem: 'article',
    class: 'report',
    content: `<p class="report-reason"><strong>${escapeHtml(report.reason)}</strong></p>
      <p class="report-meta">Reported by ${profileLink(report.reporter)},
        ${new Date(report.created).toLocaleString()}</p>
      ${body}
      <div class="report-actions"></div>
      <p class="report-status" role="status"></p>`
  });
  const actions = card.querySelector<HTMLElement>('.report-actions');
  const status = card.querySelector<HTMLElement>('.report-status');

  const act = (label: string, run: () => Promise<unknown>, done: string, danger = false) => {
    const button = elementCreate({
      elem: 'button',
      class: danger ? 'btn, btn-danger' : 'btn',
      text: label
    });
    button.type = 'button';
    button.addEventListener('click', () => {
      for (const other of card.querySelectorAll('button')) other.disabled = true;
      run()
        .then(() => {
          if (status) status.textContent = done;
          card.classList.add('report_done');
        })
        .catch((err: unknown) => {
          console.error(`${label} failed`, err);
          if (status) status.textContent = `${label} failed, try again.`;
          for (const other of card.querySelectorAll('button')) other.disabled = false;
        });
    });
    return button;
  };

  // Deleting the content also drops every report about it
  if (content) {
    const remove = () =>
      report.targetType === 'post'
        ? DataService.deletePost(report.target)
        : DataService.deleteComment(report.target);
    actions?.append(act(`Delete ${what.toLowerCase()}`, remove, `${what} deleted.`, true));
  }
  actions?.append(act('Dismiss', () => DataService.closeReport(report._id), 'Report dismissed.'));
  return card;
}

/** "#moderation": open reports for moderators. */
class ModerationView implements View {
  async render(): Promise<HTMLElement> {
    setPageLayout({ main: true, header: true });
    if (!DataService.requireCurrent().isModerator) return errorPage();

    const wrapper = elementCreate({ elem: 'div', class: 'moderation' });
    const title = elementCreate({ elem: 'h1', text: 'Reports' });
    const list = elementCreate({ elem: 'div', class: 'moderation-list' });
    const more = await loadMore(list, async page => {
      const reports = await DataService.getReports(page);
      return { elements: reports.map(reportCard), hasMore: reports.length === LIST_PAGE_SIZE };
    });
    if (list.childElementCount === 0) {
      list.append(
        elementCreate({ elem: 'p', class: 'moderation-empty', text: 'No open reports.' })
      );
    }
    wrapper.append(title, list, more);
    return wrapper;
  }
}

export const moderationPage = new ModerationView();
