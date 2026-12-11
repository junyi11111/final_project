# 07. Facade — 화면의 서버 API 호출 창구 통일

| 항목 | 내용 |
|---|---|
| 적용 기능 | 대여 신청(장비 목록), 취소(내 신청), 승인·거절·수령·반납·장비 등록·수정(관리자) |
| 위치 | `client/src/api/rentalApi.js` — `createRentalApi()`, `ApiError` / `client/src/api/index.js` — 앱에서 쓰는 `api` |
| Issue | #24 |

## 1. 문제
```js
// 적용 전 — 3개 화면에 같은 코드가 각각 있었음
const token = await auth.currentUser.getIdToken()
const res = await fetch(`/api/rentals/${rental.id}/cancel`, {
  method: 'POST', headers: { Authorization: `Bearer ${token}` } })
const body = await res.json().catch(() => ({}))
if (!res.ok) throw new Error(body.error?.message || `요청 실패 (HTTP ${res.status})`)
...
setError(err.message === 'Failed to fetch' ? '서버에 연결할 수 없습니다.' : err.message)
```
- 화면이 토큰 발급, 주소·HTTP 메서드, 응답 해석, 네트워크 오류 문구 같은 **세부 절차를 모두 알고** 있었다.
- 같은 절차가 3벌이라 하나를 고치면 나머지도 찾아 고쳐야 했다.
- 화면 코드 안에 있어 브라우저 없이는 테스트할 수 없었다.

## 2. 선택 이유와 다른 방법과의 차이
- Facade는 복잡한 하위 절차(Firebase Auth 토큰, fetch, JSON, 오류 형식) 앞에 **단순한 창구** 하나를 둔다. 화면은 `api.approve(id)`처럼 업무 이름만 부른다.
- **공통 `fetchJson(url, options)` 함수만 만드는 방법**: 중복은 줄지만 화면이 여전히 주소·메서드를 알아야 한다. 서버 주소가 바뀌면 화면들을 고쳐야 한다.
- **React Query 같은 라이브러리**: 캐시·재시도 기능이 크지만, 이 서비스의 목록은 Firestore에서 직접 읽어서 필요가 적고 의존성만 늘어난다.
- `getToken`·`fetchImpl`을 주입받게 만들어서, 같은 Facade를 **가짜 서버로 단위 테스트**할 수 있게 했다.

## 3. 구조
```mermaid
classDiagram
  class rentalApi {
    <<Facade>>
    +requestRental(input)
    +cancel(id)
    +approve(id)
    +reject(id, reason)
    +pickup(id)
    +returnRental(id)
    +createEquipment(data)
    +updateEquipment(id, patch)
  }
  class ApiError { +status +code +message }
  EquipmentPage --> rentalApi
  MyRentalsPage --> rentalApi
  AdminPage --> rentalApi
  rentalApi ..> FirebaseAuth : getToken()
  rentalApi ..> fetch : HTTP
  rentalApi ..> ApiError : 오류 변환
```

| 참여 요소 | 역할 |
|---|---|
| Facade (`createRentalApi`가 만든 객체) | 업무 이름의 메서드 8개만 노출 |
| 하위 시스템 | Firebase Auth ID 토큰, `fetch`, 서버의 `{error:{code,message}}` 응답 형식 |
| `ApiError` | 서버 메시지·코드·HTTP 상태를 담은 오류. 네트워크 실패는 `code: 'NETWORK'` |
| Client (화면 3개) | `api.cancel(rental.id)` 호출 후 `err.message`만 표시 |

## 4. 핵심 코드
```js
// 적용 후 — 내 신청 화면의 취소
await api.cancel(rental.id)

// 관리자 화면: 진행 표시·새로고침·오류 표시만 남음
const ok = await run(rental.id, () => api.approve(rental.id))
```

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| 화면의 `fetch(`·`getIdToken` 사용 | 3곳 | **0곳** |
| 화면이 아는 서버 주소 | 6종 | 0 (Facade만 앎) |
| 네트워크 오류 문구 | 3곳에 복사 | 1곳 |
| 클라이언트 단위 테스트 | 없음 | 12개 (CI에 추가) |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 가짜 fetch·토큰 | 메서드 7종 호출 | 정해진 주소·메서드·본문·`Bearer` 토큰 | 통과 |
| 같은 조건 | `requestRental`에 불필요한 필드 포함 | 필요한 5개 필드만 전송 | 통과 |
| id에 `/` 포함 | 호출 | `%2F`로 인코딩 | 통과 |
| 서버 409 + 오류 JSON | 호출 | 서버의 한국어 메시지·코드를 담은 `ApiError` | 통과 |
| 본문이 비어 있는 502 응답 | 호출 | "요청 실패 (HTTP 502)" | **처음엔 실패** → `json()` 결과가 `null`/비어 있을 때 TypeError가 나는 버그 발견·수정 후 통과 |
| 네트워크 끊김 | 호출 | "서버에 연결할 수 없습니다" | 통과 |
| 빌드·lint | `npm run build`, `oxlint` | 성공 (경고만, 기존과 같음) | 통과 |
| **합계** | client `npm test` | | **12개 통과** (서버 121개 별도) |

## 7. 장점과 한계
- **장점**: 화면에서 통신 세부가 사라졌고, 서버 주소가 바뀌어도 Facade 한 파일만 고치면 된다. 테스트로 실제 버그(빈 응답 처리)를 하나 찾았다.
- **복잡해진 부분**: 파일 2개가 늘었다.
- **한계**: Firestore 직접 읽기·쓰기(목록, 메모, 즐겨찾기)는 이 Facade를 거치지 않는다. Security Rules로 보호되는 직접 접근이 과제 요구사항이어서 의도적으로 분리했다. 다음 패턴(Adapter)에서 Firestore 오류 쪽을 정리한다.
