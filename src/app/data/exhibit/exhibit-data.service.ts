// Copyright 2022 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

import { ExhibitStore } from './exhibit.store';
import { ExhibitQuery } from './exhibit.query';
import { Injectable, inject } from '@angular/core';
import { UntypedFormControl } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { Router, ActivatedRoute } from '@angular/router';
import { Exhibit, ExhibitService, ItemStatus } from 'src/app/generated/api';
import { map, switchMap, take, tap } from 'rxjs/operators';
import { BehaviorSubject, Observable, combineLatest } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CollectionDataService } from '../collection/collection-data.service';
import { PermissionDataService } from '../permission/permission-data.service';

@Injectable({
  providedIn: 'root',
})
export class ExhibitDataService {
  private exhibitStore = inject(ExhibitStore);
  private exhibitQuery = inject(ExhibitQuery);
  private exhibitService = inject(ExhibitService);
  private collectionDataService = inject(CollectionDataService);
  private permissionDataService = inject(PermissionDataService);
  private snackBar = inject(MatSnackBar);
  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);

  private _requestedExhibitId: string;
  private _requestedExhibitId$ = this.activatedRoute.queryParamMap.pipe(
    map((params) => params.get('exhibitId') || ''),
  );
  readonly ExhibitList: Observable<Exhibit[]>;
  readonly filterControl = new UntypedFormControl();
  private filterTerm: Observable<string>;
  private sortColumn: Observable<string>;
  private sortIsAscending: Observable<boolean>;
  private _pageEvent: PageEvent = { length: 0, pageIndex: 0, pageSize: 10 };
  readonly pageEvent = new BehaviorSubject<PageEvent>(this._pageEvent);
  private pageSize: Observable<number>;
  private pageIndex: Observable<number>;

  constructor() {
    const activatedRoute = this.activatedRoute;

    this.filterTerm = activatedRoute.queryParamMap.pipe(
      map((params) => params.get('exhibitmask') || ''),
    );
    this.filterControl.valueChanges.subscribe((term) => {
      this.router.navigate([], {
        queryParams: { exhibitmask: term },
        queryParamsHandling: 'merge',
      });
    });
    this.sortColumn = activatedRoute.queryParamMap.pipe(
      map((params) => params.get('sorton') || 'name'),
    );
    this.sortIsAscending = activatedRoute.queryParamMap.pipe(
      map((params) => (params.get('sortdir') || 'asc') === 'asc'),
    );
    this.pageSize = activatedRoute.queryParamMap.pipe(
      map((params) => parseInt(params.get('pagesize') || '20', 10)),
    );
    this.pageIndex = activatedRoute.queryParamMap.pipe(
      map((params) => parseInt(params.get('pageindex') || '0', 10)),
    );
    this.ExhibitList = combineLatest([
      this.exhibitQuery.selectAll(),
      this.filterTerm,
      this.sortColumn,
      this.sortIsAscending,
      this.pageSize,
      this.pageIndex,
    ]).pipe(
      map(
        ([
          items,
          filterTerm,
          sortColumn,
          sortIsAscending,
          pageSize,
          pageIndex,
        ]) =>
          items
            ? (items as Exhibit[])
                .sort((a: Exhibit, b: Exhibit) =>
                  this.sortExhibits(a, b, sortColumn, sortIsAscending),
                )
                .filter((exhibit) =>
                  exhibit.id.toLowerCase().includes(filterTerm.toLowerCase()),
                )
            : [],
      ),
    );
  }

  private sortExhibits(a: Exhibit, b: Exhibit, column: string, isAsc: boolean) {
    switch (column) {
      case 'createdBy':
        return (a.createdBy < b.createdBy ? -1 : 1) * (isAsc ? 1 : -1);
      case 'dateCreated':
        return (
          (a.dateCreated.valueOf() < b.dateCreated.valueOf() ? -1 : 1) *
          (isAsc ? 1 : -1)
        );
      default:
        return 0;
    }
  }

  load() {
    this.exhibitStore.setLoading(true);
    this.exhibitService
      .getExhibits()
      .pipe(
        tap(() => {
          this.exhibitStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe(
        (exhibits) => {
          exhibits.forEach((a) => {
            this.setAsDates(a);
          });
          const sortedExhibits = exhibits.sort((a: Exhibit, b: Exhibit) =>
            this.sortExhibits(a, b, 'dateCreated', false),
          );
          this.exhibitStore.set(sortedExhibits);
        },
        (error) => {
          console.log(error);
          this.exhibitStore.set([]);
        },
      );
  }

  loadMine() {
    this.exhibitStore.setLoading(true);
    this.exhibitService
      .getMyExhibits()
      .pipe(
        tap(() => {
          this.exhibitStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe(
        (exhibits) => {
          exhibits.forEach((a) => {
            this.setAsDates(a);
          });
          const sortedExhibits = exhibits.sort((a: Exhibit, b: Exhibit) =>
            this.sortExhibits(a, b, 'dateCreated', false),
          );
          this.exhibitStore.set(sortedExhibits);
        },
        (error) => {
          console.log(error);
          this.exhibitStore.set([]);
        },
      );
  }

  loadByCollection(collectionId: string) {
    if (collectionId) {
      this.exhibitStore.setLoading(true);
      this.exhibitService
        .getCollectionExhibits(collectionId)
        .pipe(
          tap(() => {
            this.exhibitStore.setLoading(false);
          }),
          take(1),
        )
        .subscribe(
          (exhibits) => {
            exhibits.forEach((a) => {
              this.setAsDates(a);
            });
            this.exhibitStore.set(exhibits);
          },
          (error) => {
            console.log(error);
            this.exhibitStore.set([]);
          },
        );
    }
  }

  loadMineByCollection(collectionId: string) {
    this.exhibitStore.setLoading(true);
    this.exhibitService
      .getMyCollectionExhibits(collectionId)
      .pipe(
        tap(() => {
          this.exhibitStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe(
        (exhibits) => {
          exhibits.forEach((a) => {
            this.setAsDates(a);
          });
          this.exhibitStore.set(exhibits);
        },
        (error) => {
          console.log(error);
          this.exhibitStore.set([]);
        },
      );
  }

  loadById(id: string) {
    this.exhibitStore.setLoading(true);
    return this.exhibitService
      .getExhibit(id)
      .pipe(
        tap(() => {
          this.exhibitStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe({
        next: (s) => {
          this.setAsDates(s);
          this.exhibitStore.upsert(s.id, { ...s });
        },
        error: () => {
          this.exhibitStore.setLoading(false);
          console.log('Exhibit not found:', id);
          // Redirect to home page when exhibit doesn't exist
          this.router.navigate(['/'], {
            queryParams: {},
          });
        },
      });
  }

  unload() {
    this.exhibitStore.set([]);
  }

  add(exhibit: Exhibit) {
    this.exhibitStore.setLoading(true);
    this.exhibitService
      .createExhibit(exhibit)
      .pipe(
        switchMap((s) =>
          this.permissionDataService.emitAfterLoading(
            s,
            this.permissionDataService.loadExhibitPermissions(),
          ),
        ),
        tap(() => {
          this.exhibitStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe((s) => {
        this.setAsDates(s);
        this.exhibitStore.add(s);
      });
  }

  copy(id: string) {
    this.exhibitStore.setLoading(true);
    this.exhibitService
      .copyExhibit(id)
      .pipe(
        switchMap((s) =>
          this.permissionDataService.emitAfterLoading(
            s,
            this.permissionDataService.loadExhibitPermissions(),
          ),
        ),
        tap(() => {
          this.exhibitStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe({
        next: (s) => {
          this.setAsDates(s);
          this.exhibitStore.add(s);
        },
        error: () => {
          this.exhibitStore.setLoading(false);
        },
      });
  }

  updateExhibit(exhibit: Exhibit) {
    this.exhibitStore.setLoading(true);
    this.exhibitService
      .updateExhibit(exhibit.id, exhibit)
      .pipe(
        tap(() => {
          this.exhibitStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe((n) => {
        this.updateStore(n);
      });
  }

  delete(id: string) {
    this.exhibitService
      .deleteExhibit(id)
      .pipe(take(1))
      .subscribe(() => {
        this.deleteFromStore(id);
      });
  }

  downloadJson(id: string) {
    return this.exhibitService.downloadJson(id);
  }

  uploadJson(file: File) {
    this.exhibitStore.setLoading(true);
    this.exhibitService
      .uploadJsonFiles(file)
      .pipe(
        switchMap((s) =>
          this.permissionDataService.emitAfterLoading(
            s,
            this.permissionDataService.loadExhibitPermissions(),
            this.permissionDataService.loadCollectionPermissions(),
          ),
        ),
      )
      .subscribe({
        next: (exhibit) => {
          this.setAsDates(exhibit);
          this.exhibitStore.upsert(exhibit.id, exhibit);
          this.exhibitStore.setLoading(false);
          // The import also created the exhibit's collection.
          this.collectionDataService.loadById(exhibit.collectionId);
        },
        error: (err) => {
          this.exhibitStore.setLoading(false);
          const message =
            err?.error?.detail ||
            err?.error?.title ||
            'The uploaded file could not be processed.';
          this.snackBar.open(message, 'OK', { duration: 5000 });
        },
      });
  }
  advance(id: string) {
    this.exhibitStore.setLoading(true);
    return this.exhibitService.advanceExhibit(id).pipe(
      tap({
        next: () => this.exhibitStore.setLoading(false),
        error: () => this.exhibitStore.setLoading(false),
      }),
      take(1),
    );
  }

  setActive(id: string) {
    this.exhibitStore.setActive(id);
  }

  setPageEvent(pageEvent: PageEvent) {
    this.exhibitStore.update({ pageEvent: pageEvent });
  }

  updateStore(exhibit: Exhibit) {
    this.setAsDates(exhibit);
    this.exhibitStore.upsert(exhibit.id, exhibit);
  }

  deleteFromStore(id: string) {
    this.exhibitStore.remove(id);
  }

  setAsDates(exhibit: Exhibit) {
    // set to a date object.
    exhibit.dateCreated = new Date(exhibit.dateCreated);
    exhibit.dateModified = new Date(exhibit.dateModified);
  }
}
