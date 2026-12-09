import React,{useContext,useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ComboBox,ComboBoxStateContext,Label,Input,Button,Popover,ListBox,ListBoxItem,Text} from 'react-aria-components';
import {useReactTable,getCoreRowModel,getSortedRowModel,getPaginationRowModel,flexRender} from '@tanstack/react-table';
import './input.css';

let root;
function SearchControl({searchRef}){
 const combo=useContext(ComboBoxStateContext);
 return <div className="quick-search-control"><Input ref={searchRef} placeholder="Название, размер или артикул" onKeyDownCapture={e=>{if(e.key==='Escape'&&combo.isOpen){e.preventDefault();e.stopPropagation();combo.close();}}}/><Button aria-label="Показать найденные позиции">⌄</Button></div>;
}
function Picker({api}){
 const [query,setQuery]=useState(api.memory.query||''),[category,setCategory]=useState(api.memory.category||''),[selected,setSelected]=useState(null);
 const [qty,setQty]=useState(''),[scope,setScope]=useState(api.installation?'batch':api.memory.scope||'unit'),[group,setGroup]=useState(api.installation?'Монтаж':api.memory.group||'Общее изделие');
 const [workCategory,setWorkCategory]=useState('production'),[message,setMessage]=useState(''),[error,setError]=useState('');
 const searchRef=useRef(null),qtyRef=useRef(null);
 useEffect(()=>{searchRef.current?.focus();},[]);
 const categories=useMemo(()=>[...new Set(api.items.map(x=>x.category))].sort((a,b)=>a.localeCompare(b,'ru')),[api.items]);
 const matches=useMemo(()=>api.items.filter(x=>(!category||category===x.category)&&api.match(query,x.search||x.name+' '+x.category)),[query,category,api]);
 const choices=selected?[selected]:matches.slice(0,40);
 function search(value){setQuery(value);setSelected(null);setError('');api.remember({query:value});}
 function choose(key){const item=api.items.find(x=>x.id===key);if(!item)return;setSelected(item);setError('');if(!item.advanced)requestAnimationFrame(()=>qtyRef.current?.focus());}
 function submit(event){event.preventDefault();if(!selected){setError('Выберите позицию из списка.');searchRef.current?.focus();return;}
  if(selected.advanced){api.advanced(selected);return;}
  const result=api.add(selected.id,{qty,scope,group,category:workCategory});if(!result.ok){setError(result.message);qtyRef.current?.focus();return;}
  api.remember({scope,group});setMessage(result.message);setError('');setQty('');setSelected(null);setQuery('');api.remember({query:''});searchRef.current?.focus();
 }
 return <div className="quick-input">
  <p className="small">Найдите позицию, укажите объём и добавляйте следующую в этом же окне.</p>
  <form onSubmit={submit} noValidate>
   <div className="quick-search-grid">
    <ComboBox inputValue={query} onInputChange={search} selectedKey={selected?.id||null} onSelectionChange={choose} items={choices} allowsCustomValue menuTrigger="input" className="quick-combobox">
     <Label>Поиск {api.kind==='material'?'материала':'операции'}</Label>
     <SearchControl searchRef={searchRef}/>
     <Text slot="description">{selected?'Позиция выбрана':`Найдено: ${matches.length}${matches.length>40?' · уточните поиск, показаны первые 40':''}`}</Text>
     <Popover className="quick-popover" UNSTABLE_portalContainer={api.portalContainer}><ListBox aria-label="Найденные позиции" renderEmptyState={()=>'Ничего не найдено. Измените запрос или раздел.'}>{item=><ListBoxItem id={item.id} textValue={item.name} className="quick-option"><Text slot="label">{item.name}</Text><Text slot="description">{item.category} · {api.money(item.price)} / {item.unit}{item.advanced?' · требуется настройка':''}</Text></ListBoxItem>}</ListBox></Popover>
    </ComboBox>
    <label className="quick-field">Раздел<select value={category} onChange={e=>{setCategory(e.target.value);setSelected(null);api.remember({category:e.target.value});}}><option value="">Все разделы</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
   </div>
   {selected&&<section className="quick-selected" aria-label="Выбранная позиция"><strong>{selected.name}</strong><span>{api.money(selected.price)} / {selected.unit}</span>{selected.price===null&&<p className="warning">Цена неизвестна. После добавления укажите её в настройке позиции.</p>}
    {selected.advanced?<p className="small">Объём и параметры задаются в редакторе этой операции.</p>:<>
     <div className="quick-fields"><label className="quick-field">Объём, {selected.unit}<input ref={qtyRef} value={qty} onChange={e=>setQty(e.target.value)} inputMode="decimal" aria-invalid={!!error} aria-describedby={error?'quick-input-error':undefined}/></label>
     <label className="quick-field">Объём относится<select value={scope} disabled={api.installation} onChange={e=>setScope(e.target.value)}><option value="unit">К одному изделию</option><option value="batch">Ко всей партии</option></select></label></div>
     <details><summary>Группа и назначение</summary><label className="quick-field">Группа<input value={group} disabled={api.installation} onChange={e=>setGroup(e.target.value)}/></label>{api.kind==='work'&&!api.installation&&<label className="quick-field">Назначение работы<select value={workCategory} onChange={e=>setWorkCategory(e.target.value)}><option value="production">Изготовление</option><option value="design">Проектирование</option><option value="installation">Монтаж</option><option value="delivery">Доставка заказчику</option></select></label>}</details>
     <p className="small">Запас и закупочную кратность можно уточнить во «Все настройки». Новая строка требует проверки.</p>
    </>}
    <div className="mini-actions"><button type="submit" className="primary">{selected.advanced?'Настроить операцию':'Добавить и продолжить'}</button>{!selected.advanced&&<button type="button" onClick={()=>api.advanced(selected,{qty,scope,group,category:workCategory})}>Все настройки</button>}{!selected.production&&<button type="button" onClick={()=>api.source(selected)}>Источник цены</button>}</div>
   </section>}
   {error&&<p className="field-error" role="alert" id="quick-input-error">{error}</p>}
   <p className="quick-status" role="status" aria-live="polite">{message}</p>
  </form>
  <div className="mini-actions"><button type="button" onClick={api.manual}>Своя позиция</button><button type="button" onClick={api.legacy}>Расширенный справочник</button></div>
 </div>;
}
function Quantity({line,api,onUpdate}){
 const [value,setValue]=useState(line.qty??''),[error,setError]=useState('');
 useEffect(()=>setValue(line.qty??''),[line.qty]);
 if(!line.editable)return <span>{api.dec(line.qty)} {line.unit}<small className="source">В настройках позиции</small></span>;
 function save(){const result=api.quantity(line.id,value);if(!result.ok){setError('Объём не сохранён. Проверьте значение и доступное место.');setValue(line.qty??'');}else{setError('');onUpdate(result.rows);}}
 return <><input className="quick-qty" aria-label={'Объём: '+line.name} inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} onBlur={save} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}} aria-invalid={!!error}/>{error&&<p role="alert" className="field-error">{error}</p>}</>;
}
function Sheet({api}){
 const [rows,setRows]=useState(api.rows),[query,setQuery]=useState(''),[sorting,setSorting]=useState([]),[selection,setSelection]=useState({}),[group,setGroup]=useState(''),[scope,setScope]=useState(''),[message,setMessage]=useState('');
 const data=useMemo(()=>rows.filter(x=>api.match(query,x.name+' '+x.group)),[rows,query,api]);
 const columns=useMemo(()=>[
  {id:'select',header:({table})=><input type="checkbox" aria-label="Выбрать все доступные найденные позиции" checked={table.getIsAllRowsSelected()} onChange={table.getToggleAllRowsSelectedHandler()}/>,cell:({row})=><input type="checkbox" aria-label={'Выбрать: '+row.original.name} disabled={!row.getCanSelect()} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()}/>},
  {accessorKey:'name',header:'Наименование',cell:({row})=><><strong>{row.original.name}</strong><small className="source">{row.original.unit}{row.original.kind==='material'?` · Нужно: ${api.dec(row.original.need)} · Покупаем: ${api.dec(row.original.purchase)}`:''}</small></>},
  {accessorKey:'qty',header:'Объём',cell:({row})=><Quantity line={row.original} api={api} onUpdate={setRows}/>},
  {accessorKey:'group',header:'Группа'},
  {accessorKey:'scope',header:'Учёт',cell:({getValue})=>getValue()==='batch'?'На партию':'На изделие'},
  {accessorKey:'amount',header:'Затраты, ₽',cell:({getValue})=>api.money(getValue()),sortUndefined:'last'},
  {id:'edit',header:'',cell:({row})=><button type="button" onClick={()=>api.edit(row.original.id)} aria-label={'Настроить: '+row.original.name}>Настроить</button>}
 ].filter(column=>!api.installation||column.id!=='select'),[api]);
 const table=useReactTable({data,columns,state:{sorting,rowSelection:selection},onSortingChange:setSorting,onRowSelectionChange:setSelection,getRowId:l=>l.id,enableRowSelection:row=>row.original.editable,getCoreRowModel:getCoreRowModel(),getSortedRowModel:getSortedRowModel(),getPaginationRowModel:getPaginationRowModel(),initialState:{pagination:{pageSize:30}},autoResetPageIndex:true});
 const ids=Object.keys(selection).filter(id=>selection[id]);
 function bulk(e){e.preventDefault();const result=api.bulk(ids,{group,scope});setMessage(result.ok?'Изменено позиций: '+ids.length:result.message);if(result.ok){setRows(result.rows);setSelection({});}}
 return <div className="quick-input"><p className="small">Объёмы сохраняются после выхода из поля. Нажмите заголовок для сортировки. Для операций с формулами используйте «Настроить».</p>
  <div className="quick-search-grid"><label className="quick-field">Найти в расчёте<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Название или группа" autoFocus/></label><label className="quick-field">Сортировать<select value={sorting.length?sorting[0].id+':'+(sorting[0].desc?'desc':'asc'):''} onChange={e=>{const [id,direction]=e.target.value.split(':');setSorting(id?[{id,desc:direction==='desc'}]:[]);}}><option value="">По порядку добавления</option><option value="name:asc">Название: А–Я</option><option value="name:desc">Название: Я–А</option><option value="qty:asc">Объём: по возрастанию</option><option value="qty:desc">Объём: по убыванию</option><option value="group:asc">Группа: А–Я</option><option value="group:desc">Группа: Я–А</option><option value="scope:asc">Учёт: на партию сначала</option><option value="scope:desc">Учёт: на изделие сначала</option><option value="amount:asc">Затраты: по возрастанию</option><option value="amount:desc">Затраты: по убыванию</option></select></label></div>
  {!api.installation&&<><div className="mini-actions"><span>Выбрано: {ids.length}</span><button type="button" disabled={!data.some(l=>l.editable)} onClick={()=>table.toggleAllRowsSelected(true)}>Выбрать найденные</button>{ids.length>0&&<button type="button" onClick={()=>setSelection({})}>Снять выбор</button>}</div>{ids.length>0&&<form className="quick-bulk" onSubmit={bulk}><label className="quick-field">Новая группа<input value={group} onChange={e=>setGroup(e.target.value)} placeholder="Оставить прежнюю"/></label><label className="quick-field">Область учёта<select value={scope} onChange={e=>setScope(e.target.value)}><option value="">Оставить прежнюю</option><option value="unit">На изделие</option><option value="batch">На партию</option></select></label><button type="submit">Применить к выбранным</button></form>}</>}
  <p role="status" aria-live="polite">{message}</p>
  <div className="quick-sheet-scroll"><table className="quick-sheet"><caption className="small">Найдено позиций: {data.length} из {rows.length}. Суммы рассчитываются по текущей методике.</caption><thead>{table.getHeaderGroups().map(hg=><tr key={hg.id}>{hg.headers.map(h=><th key={h.id} scope="col" aria-sort={h.column.getIsSorted()==='asc'?'ascending':h.column.getIsSorted()==='desc'?'descending':undefined}>{h.column.getCanSort()?<button type="button" onClick={h.column.getToggleSortingHandler()}>{flexRender(h.column.columnDef.header,h.getContext())} {h.column.getIsSorted()==='asc'?'↑':h.column.getIsSorted()==='desc'?'↓':''}</button>:flexRender(h.column.columnDef.header,h.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(row=><tr key={row.id}>{row.getVisibleCells().map(cell=><td key={cell.id} data-label={typeof cell.column.columnDef.header==='string'?cell.column.columnDef.header:cell.column.id==='select'?'Выбрать':'Действия'}>{flexRender(cell.column.columnDef.cell,cell.getContext())}</td>)}</tr>)}</tbody></table></div>
  {!data.length&&<p>Позиции не найдены. Измените запрос или добавьте их из справочника.</p>}
  <div className="mini-actions"><button disabled={!table.getCanPreviousPage()} onClick={()=>table.previousPage()}>Предыдущие</button><span>Страница {table.getState().pagination.pageIndex+1} из {Math.max(1,table.getPageCount())}</span><button disabled={!table.getCanNextPage()} onClick={()=>table.nextPage()}>Следующие</button></div>
 </div>;
}
window.QuickInputUI={mount(node,api){api.portalContainer=node.closest('dialog');root=createRoot(node);root.render(api.view==='sheet'?<Sheet api={api}/>:<Picker api={api}/>);},unmount(){if(root){root.unmount();root=null;}}};
