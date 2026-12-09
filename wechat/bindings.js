const statusLabels = { claiming: '认领中', closed: '已结束', withdrawn: '已撤回' };
const tierLabels = { high: '高度相似', confirm: '需要你确认', weak: '可能相关' };

// detailUrl 由接入方传入已注册的原生详情路由。completedClaim 仅在已有核销记录时传入。
function toCard(match, detailUrl, completedClaim) {
  const item = match.item;
  let statusText = statusLabels[item.status] || '状态待确认';
  let tone = '';
  if (item.status === 'active' && (item.kind === 'lost' || item.kind === 'found')) {
    statusText = item.kind === 'lost' ? '寻找中' : '待认领';
    tone = item.kind === 'lost' ? 'zx-seeking' : 'zx-found';
  }
  if (item.status === 'closed' && completedClaim && completedClaim.item_id === item.id &&
      completedClaim.status === 'closed' && completedClaim.closed_at) {
    statusText = '已招领';
    tone = 'zx-found';
  }
  return {
    id: item.id, title: item.title, location: item.location, occurred_text: item.occurred_text,
    cover_url: item.cover_url || '', detailUrl, statusText, tone, matchText: tierLabels[match.tier] || '',
    reason: (match.explain || []).join(' · '), difference: (match.differences || []).join(' · '),
  };
}

const fieldEvents = {
  onFieldFocus(event) { this.setData({ focusKey: event.currentTarget.dataset.key }); },
  onFieldBlur(event) {
    if (this.data.focusKey === event.currentTarget.dataset.key) this.setData({ focusKey: '' });
  },
  onFieldInput(event) {
    const key = event.currentTarget.dataset.key;
    this.setData({ ['form.' + key]: event.detail.value });
  },
};

function onCoverError(event) {
  const { id, src } = event.currentTarget.dataset;
  const index = this.data.cards.findIndex(card => card.id === id && card.cover_url === src);
  if (index !== -1) this.setData({ ['cards[' + index + '].cover_url']: '' });
}

module.exports = { toCard, fieldEvents, onCoverError };
