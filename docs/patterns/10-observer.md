# 10. Observer — 처리 결과 알림(토스트)

| 항목 | 내용 |
|---|---|
| 적용 기능 | 대여 신청·취소, 관리자 처리, 장비 등록·수정, 메모·관심 장비·이름 저장의 성공 안내 |
| 위치 | `client/src/notify/NotificationCenter.js` — Subject / `client/src/components/Toaster.jsx` — Observer |
| 발행하는 화면 | 장비 목록, 내 신청, 내 정보, 관리자 |
| Issue | #31 |

## 1. 문제
```jsx
// 적용 전 — 화면마다 notice 상태를 따로 두고 페이지 위쪽에 문장으로 표시
const [notice, setNotice] = useState('')
setNotice(`'${item.name}' 대여 신청이 접수되었습니다.`)
{notice && <p className="success">{notice}</p>}
```
- 안내 방식이 화면마다 달랐다: 장비 목록·관리자·내 정보는 각자 상태 변수를 두었고, **내 신청(취소·메모 저장·관심 장비 삭제)과 관심 장비 추가는 성공해도 아무 안내가 없었다.**
- 안내 문구가 페이지 위쪽에 있어서 아래로 스크롤한 상태에서 버튼을 누르면 안내가 보이지 않았다.

## 2. 선택 이유와 다른 방법과의 차이
- "일이 일어났다"는 사실을 **발행하는 쪽**(각 화면)과 **보여 주는 쪽**(토스트)을 분리하는 것이 Observer다. 화면은 `notifications.success('...')`만 부르고, 누가 어떻게 보여 주는지 모른다.
- **React Context + 상태**: 리액트 트리 안에서만 쓸 수 있고, 테스트에 리액트 렌더링이 필요하다. Subject를 순수 JS 클래스로 만들어서 브라우저 없이 테스트할 수 있게 했다.
- **토스트 라이브러리**(react-toastify 등): 내부적으로 같은 구조다. 과제의 패턴 구현을 직접 보여 주고 의존성을 늘리지 않으려고 직접 만들었다.
- 구독자를 더 붙이는 것(예: 알림 기록, 소리)은 발행하는 화면 코드를 바꾸지 않고 가능하다.

## 3. 구조
```mermaid
classDiagram
  class NotificationCenter {
    <<Subject>>
    -listeners: Set
    +subscribe(listener) unsubscribe
    +notify(type, message)
    +success(message)
    +error(message)
    +info(message)
  }
  class Toaster {
    <<Observer>>
    화면 오른쪽 아래에 3.5초 표시
  }
  EquipmentPage ..> NotificationCenter : success()
  MyRentalsPage ..> NotificationCenter : success()/info()
  ProfilePage ..> NotificationCenter : success()
  AdminPage ..> NotificationCenter : success()
  NotificationCenter --> Toaster : 알림 전달
  Toaster ..> NotificationCenter : subscribe (화면이 사라질 때 해제)
```

| 참여 요소 | 역할 |
|---|---|
| Subject (`NotificationCenter`) | 구독자 목록 관리, 알림마다 고유 id 부여 후 모두에게 전달. 한 구독자의 오류가 다른 구독자를 막지 않음 |
| Observer (`Toaster`) | 마운트 시 구독, 언마운트 시 해제·타이머 정리. 최대 3개, 3.5초 후 자동 사라짐, `aria-live`로 화면 읽기 프로그램에도 전달 |
| 발행자 (화면 4개) | 처리 성공 시 알림 발행. 오류는 입력 근처에 남겨야 해서 기존처럼 화면 안에 표시 |

## 4. 핵심 코드
```js
notify(type, message) {
  const notification = { id: this.#nextId++, type, message }
  for (const listener of [...this.#listeners]) {
    try { listener(notification) } catch (err) { console.error('알림 구독자 오류', err) }
  }
}
```
```jsx
// Toaster — 구독과 해제
useEffect(() => {
  const unsubscribe = center.subscribe((n) => { setItems(...); setTimeout(...) })
  return () => { unsubscribe(); timers.forEach(clearTimeout) }
}, [center])

// 화면 — 발행만
await api.cancel(rental.id)
notifications.success(`'${rental.equipmentName}' 신청을 취소했습니다.`)
```

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| 화면별 `notice`/`message` 상태 | 3개 화면 | **0개** |
| 성공 안내가 있는 동작 | 4가지 (신청, 관리자 처리, 장비 등록, 이름 저장) | **11가지** (+ 취소, 메모 저장, 관심 장비 추가·삭제·메모, 장비 수정) |
| 안내 위치 | 페이지 위쪽 (스크롤하면 안 보임) | 화면 오른쪽 아래 고정 (모바일은 아래쪽 전체 폭) |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 구독자 2개 | `success()` | 둘 다 같은 알림 수신 | 통과 |
| 구독 후 해제 | `info()` | 받지 않음, 구독자 0 | 통과 |
| 구독자 없음 | `error()` | 오류 없이 끝남 | 통과 |
| 첫 구독자가 예외 | `success()` | 두 번째 구독자는 정상 수신 | 통과 |
| 같은 문구 연속 발행 | id 비교 | 서로 다름 | 통과 |
| 알림 처리 중 구독 해제 | `info()` | 이번 알림은 모두에게 전달 | 통과 |
| 빌드·lint | `npm run build`, `oxlint` | 성공, 경고 수 변화 없음(6개) | 통과 |
| **합계** | client `npm test` | | **27개 통과** (이전 21 + 신규 6) |

배포 후 브라우저 확인 결과는 PR 코멘트에 기록한다.

## 7. 장점과 한계
- **장점**: 모든 화면의 성공 안내가 같은 모양·같은 위치로 통일되었고, 안내가 없던 동작 7가지에 안내가 생겼다.
- **복잡해진 부분**: 알림이 어디서 오는지 찾으려면 `notifications.` 호출을 검색해야 한다.
- **한계**: 알림 센터가 모듈 하나로 공유되는 객체라서, 서로 다른 알림 영역을 두려면 `Toaster center={...}`로 다른 센터를 넘겨야 한다. 새로고침하면 표시 중이던 알림은 사라진다.
