# 11. Strategy — 대여 목록 정렬 방식 선택

| 항목 | 내용 |
|---|---|
| 적용 기능 | 내 신청 목록, 관리자 대여 신청 관리 목록의 정렬 |
| 위치 | `client/src/sort/rentalSort.js` — 정렬 전략 4개, `getSortStrategy`, `sortRentals` / `client/src/components/SortSelect.jsx` |
| Issue | #33 |

## 1. 문제
```js
// 적용 전 — 두 화면 모두 최신순으로 고정
setRentals(rs.docs.map(fromSnapshot).sort(newestFirst))
```
- 관리자는 "승인 대기 건 먼저", "곧 수령할 대여 먼저" 순서로 보고 싶어도 방법이 없었다. 신청이 많아지면 처리할 건을 찾기 어렵다.
- 정렬 기준을 추가하려면 각 화면의 `sort` 부분을 `if`/`switch`로 고쳐야 했다.

## 2. 선택 이유와 다른 방법과의 차이
- 같은 일(정렬)을 하는 **여러 방법 중 하나를 실행 중에 골라 바꾸는** 것이 Strategy다. 정렬 기준마다 `{ key, label, compare }` 객체를 두고, 화면은 고른 전략의 `compare`로 정렬만 한다.
- **화면 안 switch 문**: 기준이 늘 때마다 두 화면의 switch를 모두 고쳐야 한다. 선택 목록(드롭다운)의 항목도 따로 관리해야 한다.
- **Firestore `orderBy` 쿼리**: 정렬마다 인덱스가 필요하고, "처리 필요한 순"처럼 상태별 우선순위가 있는 정렬은 쿼리로 표현할 수 없다. 목록 크기가 작아서 화면에서 정렬하는 것이 맞다.
- 전략 목록 하나가 **드롭다운 항목과 정렬 동작을 함께** 정의하므로 둘이 어긋날 수 없다.

## 3. 구조
```mermaid
classDiagram
  class SortStrategy {
    <<interface>>
    +key
    +label
    +compare(a, b)
  }
  SortStrategy <|.. 최신신청순
  SortStrategy <|.. 대여시작일빠른순
  SortStrategy <|.. 처리필요한순
  SortStrategy <|.. 장비이름순
  class sortRentals { +sortRentals(list, strategy) 새 배열 }
  MyRentalsPage --> sortRentals : Context
  AdminPage --> sortRentals : Context
  SortSelect --> SortStrategy : 목록 표시·선택
```

| 전략 | 기준 | 같을 때 |
|---|---|---|
| 최신 신청순 (기본) | 신청 시각 최신 | - |
| 대여 시작일 빠른순 | 시작일 오름차순 | 최신 신청순 |
| 처리 필요한 순 | 신청 → 승인 → 대여 중 → 종료(반납·취소·거절) | 시작일순 |
| 장비 이름순 | 장비 이름 (한글 정렬) | 시작일순 |

## 4. 핵심 코드
```js
export const SORT_STRATEGIES = [
  { key: 'newest', label: '최신 신청순', compare: newestFirst },
  { key: 'needsAction', label: '처리 필요한 순', compare: (a, b) => actionRank(a) - actionRank(b) || byStartDate(a, b) },
  ...
]
export const sortRentals = (list, strategy) => [...list].sort(strategy.compare)

// 화면 (Context)
const visible = sortRentals(filtered, getSortStrategy(sortKey))
<SortSelect value={sortKey} onChange={setSortKey} />
```

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| 정렬 방식 | 최신순 고정 | 4가지 선택 |
| 새 정렬 기준 추가 | 화면 2개의 정렬 코드 수정 | 전략 배열에 1개 추가 (드롭다운 자동 반영) |
| 정렬 시 원본 배열 | 직접 변경 (`.sort`) | 새 배열 반환 |
| 관리자 필터(상태 탭) | 있음 | 그대로 + 필터 결과에 정렬 적용 |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 상태·시작일·장비·신청 시각이 다른 5건 | 전략 4개로 정렬 | 표의 기준대로 순서 | 통과 (4개) |
| 같은 목록 | 정렬 후 원본 확인 | 원본 순서 그대로 | 통과 |
| 없는 key | `getSortStrategy` | 최신순 | 통과 |
| 전략 목록 | 형식·key 중복 확인 | 모두 compare 함수, key 고유 | 통과 |
| 빌드·lint | `npm run build`, `oxlint` | 성공, 경고 수 변화 없음(6개) | 통과 |
| **합계** | client `npm test` | | **34개 통과** (이전 27 + 신규 7) |

배포 후 브라우저 확인 결과는 PR 코멘트에 기록한다.

## 7. 장점과 한계
- **장점**: 관리자가 처리할 건을 먼저 볼 수 있게 되었고, 정렬 기준 추가가 화면 수정 없이 가능하다.
- **복잡해진 부분**: 정렬 하나에 파일 2개(전략, 선택 컴포넌트)가 생겼다.
- **한계**: 선택한 정렬은 새로고침하면 기본값으로 돌아간다. 목록 전체를 한 번에 읽어 화면에서 정렬하므로, 신청이 수천 건 이상으로 많아지면 서버 정렬·페이지 나누기가 필요하다.
