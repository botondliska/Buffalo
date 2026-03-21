import { Component, inject, OnInit, OnDestroy, ElementRef, Renderer2, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './game.html',
  styleUrls: ['./game.scss'],
  encapsulation: ViewEncapsulation.None
})

export class GameComponent implements OnInit, OnDestroy {
  rewardKeys = ['reward1', 'reward2', 'reward3', 'reward4', 'reward5', 'reward6', 'reward7', 'reward8'];
  rewardIcons: { [key: string]: string } = {
    reward1: '💰', reward2: '💎', reward3: '🪙', reward4: '🏺',
    reward5: '👑', reward6: '💍', reward7: '📜', reward8: '🏆'
  };
  rewardCounts: { [key: string]: number } = {
    reward1: 0, reward2: 0, reward3: 0, reward4: 0,
    reward5: 0, reward6: 0, reward7: 0, reward8: 0
  };
  totalTaps = 0;
  showStats = false; // Controls the popup

  private http = inject(HttpClient);
  private router = inject(Router);
  private el = inject(ElementRef);
  private renderer = inject(Renderer2);

  // Batching mechanism to prevent spamming the backend
  private unsavedClicks = 0;
  private clickSyncInterval: any;

  ngOnInit() {
    this.fetchRewards();
    // Synchronize clicked data every 2 seconds if there are unsaved clicks
    this.clickSyncInterval = setInterval(() => this.syncClicks(), 2000);
  }

  ngOnDestroy() {
    // Ensure we don't leak memory and send the last bit of clicks if user leaves
    if (this.clickSyncInterval) {
      clearInterval(this.clickSyncInterval);
    }
    this.syncClicks();
  }

  getHeaders() {
    const token = localStorage.getItem('token');
    return new HttpHeaders().set('Authorization', `Bearer ${token}`);
  }

  fetchRewards() {
    this.http.get('http://localhost:8000/api/user/rewards', { headers: this.getHeaders() })
      .subscribe({
        next: (res: any) => {
          this.rewardCounts = res.rewards;
          this.totalTaps = res.totalTaps || 0;
        },
        error: () => {
          // If token is invalid or missing, kick them back to login
          localStorage.removeItem('token');
          this.router.navigate(['/']);
        }
      });
  }

  handleTap(event: MouseEvent) {
    // If the stats panel is open, don't count taps on the background
    if (this.showStats) return;

    this.totalTaps++;
    this.unsavedClicks++; // Increment local batch counter instead of sending immediate HTTP request

    if (Math.random() < 0.10) this.spawnReward('reward1');
    if (Math.random() < 0.08) this.spawnReward('reward2');
    if (Math.random() < 0.06) this.spawnReward('reward3');
    if (Math.random() < 0.05) this.spawnReward('reward4');
    if (Math.random() < 0.04) this.spawnReward('reward5');
    if (Math.random() < 0.03) this.spawnReward('reward6');
    if (Math.random() < 0.02) this.spawnReward('reward7');
    if (Math.random() < 0.01) this.spawnReward('reward8');
  }

  spawnReward(type: string) {
    const padding = 60; // Keep icons away from the window edges
    const x = padding + Math.random() * (window.innerWidth - padding * 2);
    const y = padding + Math.random() * (window.innerHeight - padding * 2);

    // Create the HTML elements dynamically outside of Angular's array state
    const rewardDiv = this.renderer.createElement('div');
    this.renderer.addClass(rewardDiv, 'collectible-item');
    this.renderer.setStyle(rewardDiv, 'left', `${x}px`);
    this.renderer.setStyle(rewardDiv, 'top', `${y}px`);

    const iconSpan = this.renderer.createElement('span');
    const iconText = this.renderer.createText(this.rewardIcons[type] || '✨');
    this.renderer.appendChild(iconSpan, iconText);
    this.renderer.appendChild(rewardDiv, iconSpan);

    // Add click listener purely to this node
    this.renderer.listen(rewardDiv, 'click', (event: MouseEvent) => {
      event.stopPropagation(); // Don't count as a background game tap
      if (rewardDiv.parentNode) {
        this.renderer.removeChild(rewardDiv.parentNode, rewardDiv);
      }
      this.addReward(type);
    });

    const viewport = this.el.nativeElement.querySelector('.game-viewport');
    this.renderer.appendChild(viewport, rewardDiv);

    // Strict 5-second automatic removal guarantee directly touching the DOM
    setTimeout(() => {
      if (rewardDiv.parentNode) {
        this.renderer.removeChild(viewport, rewardDiv);
      }
    }, 5000);
  }

  // Sync batch to backend 
  syncClicks() {
    if (this.unsavedClicks > 0) {
      const clicksToSend = this.unsavedClicks;
      this.unsavedClicks = 0; // Reset eagerly
      
      this.http.post('http://localhost:8000/api/user/click', { count: clicksToSend }, { headers: this.getHeaders() })
        .subscribe({
          error: (err) => {
            console.error("Failed to sync clicks to backend", err);
            this.unsavedClicks += clicksToSend; // Add back if failed
          }
        });
    }
  }

  toggleStats(event: MouseEvent) {
    event.stopPropagation(); // Prevents the tap from counting as a game click
    this.showStats = !this.showStats;
  }

  addReward(type: string) {
    // Optimistic UI update
    this.rewardCounts[type]++;
    
    // Send to backend
    this.http.post('http://localhost:8000/api/user/rewards', { reward_type: type }, { headers: this.getHeaders() })
      .subscribe({
        error: (err) => {
          console.error("Failed to save reward to backend", err);
          // Rollback if needed
          this.rewardCounts[type]--;
        }
      });
  }
}