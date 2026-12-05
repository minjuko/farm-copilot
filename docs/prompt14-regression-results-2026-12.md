# Prompt 14 Farm Copilot 회귀 결과 (2026-12-05)

## FC-14A stale-response guard 대조군

현재 checkout과 보호 파일을 변경하지 않고 임시 detached worktree에서만 `useSessionDetails.js`를 guard 도입 전 버전으로 바꿔 전용 Jest suite를 실행했다. 5개 테스트가 모두 실패했다. stale 성공이 새 route 결과를 덮는 경우, 빠른 route 변경 뒤 오래된 결과가 보이는 경우, 이전 응답이 최신 오류 상태를 덮는 경우, unmount 뒤 stale 401이 Login으로 이동하는 경우 등이 재현됐다. 원래 checkout의 guard 적용 버전에서는 같은 suite 5/5 통과했다. sequence guard는 화면 상태와 인증 이동을 보호하지만 HTTP 요청을 취소하지 않는다.

## 전체 회귀 결과

- Frontend: `CI=true npm test -- --watchAll=false --runInBand`에서 35 suites / 209 tests 중 34 suites 통과. 기존 보호 untracked `useSoilAnalysis.test.js`의 5개 실패만 남았다. 해당 mock은 `useLoading` API와 hook의 `setIsLoading` 호출이 맞지 않아 `getSoilExamData` 실행 전 실패한다. 보호 파일은 수정하지 않았다.
- Frontend lint 및 `CI=true npm run build` 통과.
- Browser E2E: `CI=true npm run test:e2e`, 45건 중 43 통과 / 2 skip / 실패 0. Skip은 mobile project에서 제외된 Django ownership 격리 시나리오다.
- Backend 전체 285 tests, OK, skipped=1.
- 초기 sandbox 실행은 자식 프로세스 생성 `EPERM`으로 중단됐고 승인된 재실행은 완료됐다. 테스트 실패로 집계하지 않았다. 테스트용 로컬 Farm 의존성 폴더를 복구했으며 package manifest/lockfile과 추적 파일은 바뀌지 않았다.
- 이번 검수에서 제품 코드 변경은 없다. 기존 PR #2의 CI #87은 기존 HEAD만 검증한다.

## 선택 성능 분석

Chart.js 실제 브라우저 update/destroy 및 main-thread 비용은 측정하지 않았다. 코드 검토만으로 개선 필요성이 입증되지 않아 선택 과제로 보류한다. 실제 측정에는 대표 세션 데이터와 사용자 수준 브라우저의 interaction trace가 필요하다. 현재 정적 구조만 확인했으며 실제 렌더 비용·전후 비교가 없어 성과로 쓸 수 없다.
