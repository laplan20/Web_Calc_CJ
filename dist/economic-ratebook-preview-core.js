(function(root, factory){
  'use strict';
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CJEconomicRatebookPreview = api;
})(typeof window !== 'undefined' ? window : globalThis, function(root){
  'use strict';
  // This is a projection, not a rate repository or a calculation method.
  const schema = 'cj-economic-ratebook/1';
  const record = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const label = v => typeof v === 'string' && !!v.trim();
  const numeric = v => Number.isFinite(v) && v >= 0;
  const locked = v => v.auto_apply === false && v.can_issue === false;
  function check(condition, message){
    if (!condition) throw new Error(message);
  }
  function index(rows, key, title){
    check(Array.isArray(rows), 'Отсутствует раздел: ' + title);
    const map = new Map();
    for (const row of rows){
      check(record(row) && label(row[key]) && !map.has(row[key]), 'Пустой или повторный код: ' + title);
      map.set(row[key], row);
    }
    return map;
  }
  function preview(input, catalog = root.PRODUCTION_CATALOG){
    let book = input;
    if (typeof input === 'string'){
      try { book = JSON.parse(input.replace(/^\uFEFF/, '')); }
      catch { throw new Error('Не удалось прочитать JSON экономического справочника.'); }
    }
    check(record(book) && book.schema === schema && label(book.revision) && book.currency === 'RUB',
      'Нужна ревизия cj-economic-ratebook/1 в рублях.');
    check(locked(book) && book.status === 'estimated_unapproved', 'Допускается только закрытая неутверждённая ревизия.');
    const summary = book.summary;
    check(record(summary) && typeof summary.catalog_blob_sha === 'string' && /^[0-9a-f]{40}$/.test(summary.catalog_blob_sha),
      'Не указан корректный SHA исходного каталога.');
    const operations = index(book.operations, 'code', 'операции');
    const machines = index(book.machines, 'id', 'оборудование');
    const prices = index(book.prices, 'id', 'ресурсы');
    const centers = index(book.centers, 'center', 'центры затрат');
    check(operations.size > 0 && operations.size === summary.operation_count, 'Не сходится количество операций.');
    const local = catalog == null ? null : index(catalog.operations, 'code', 'локальный каталог');
    check(!local || local.size === operations.size, 'Состав локального каталога отличается.');
    const rows = [];
    let blockedActiveCount = 0, excludedCount = 0;
    for (const op of operations.values()){
      check(locked(op) && op.approval === 'pending_cj', 'Неверный статус согласования операции.');
      check([op.name, op.unit, op.post, op.shop].every(label) && centers.has(op.center)
          && ['active', 'excluded', 'inactive'].includes(op.scope), 'Неверные реквизиты операции.');
      if (local){
        const match = local.get(op.code);
        check(match && match.unit === op.unit && match.post_id === op.post && match.shop_id === op.shop,
          'Операция, единица, пост или цех не совпадают с локальным каталогом.');
      }
      const full = op.full_reference_cost_rub, partial = op.known_partial_rub;
      const incomplete = full === null;
      check([partial, op.direct_labor_rub, op.local_oh_rub, op.corporate_rub, op.machine_rub,
        op.consumables_or_external_rub, op.linked_operator_full_rub].every(numeric)
        && typeof op.blockers === 'string' && label(op.blockers) === incomplete
        && (incomplete ? op.base_without_linked_operator === null :
          numeric(full) && partial === full && numeric(op.base_without_linked_operator) && op.scope === 'active'),
        'Неверная сумма или признак неполной операции.');
      if (op.scope !== 'active') excludedCount++;
      else if (incomplete) blockedActiveCount++;
      // Explicit allowlist: never copy staff, budget, raw source or pricing data into the projection.
      rows.push(Object.freeze({code:op.code, name:op.name, unit:op.unit, post:op.post, scope:op.scope,
        fullReferenceCostRub:full, knownPartialRub:partial, blockers:op.blockers, status:op.approval}));
    }
    const incompleteCount = blockedActiveCount + excludedCount;
    check(summary.blocked_active_count === blockedActiveCount && summary.excluded_count === excludedCount &&
      summary.numeric_reference_count === rows.length - incompleteCount, 'Итоги ревизии не совпадают с операциями.');
    check(Array.isArray(book.operation_components), 'Отсутствует состав операций.');
    for (const part of book.operation_components){
      check(record(part) && operations.has(part.code) && [part.quantity, part.rate_rub, part.amount_rub].every(numeric),
        'Неверная ссылка или величина компонента.');
      const resource = part.component_type === 'machine' ? machines.get(part.resource_id) :
        part.component_type === 'consumable' ? prices.get(part.resource_id) : null;
      check(resource && part.rate_rub === (part.component_type === 'machine' ? resource.full_resource_rub_h : resource.price_rub)
        && label(part.unit) && part.unit === (part.component_type === 'machine' ? 'маш·ч' : resource.unit),
        'Не совпадает ресурс, ставка или единица компонента.');
    }
    return Object.freeze({schema, revision:book.revision, currency:book.currency, status:book.status,
      auto_apply:false, can_issue:false, catalogBlobSha:summary.catalog_blob_sha, catalogChecked:!!local,
      operationCount:rows.length, componentCount:book.operation_components.length, incompleteCount,
      blockedActiveCount, excludedCount, rows:Object.freeze(rows)});
  }
  return Object.freeze({preview});
});
